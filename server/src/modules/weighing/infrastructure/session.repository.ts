import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import type { WriteBack } from '../domain/completion-policy';
import type { WeighingRecordDraft } from '../domain/weighing-record';
import type { SessionComponent, SessionEvent, SessionStatus } from '../domain/weighing-session';

export interface StoredSession {
  sessionId: string;
  batchId: string;
  operatorId: string;
  status: SessionStatus;
  batch: { orderNo: string; machine: string; shade: string };
  startedAt: Date;
  completedAt: Date | null;
  components: SessionComponent[];
  /** The write-back to OrgaTEX; null until the session is COMPLETE (bolt 014, ADR-006). */
  writeBack: WriteBack | null;
}

/** What a completion sets on the session row, in the same transaction (ADR-006 point 1). */
export interface CompletionChange {
  completedAt: Date;
  writeBack: WriteBack;
}

export interface NewSession {
  batchId: string;
  operatorId: string;
  batch: { orderNo: string; machine: string; shade: string };
  startedAt: Date;
  components: SessionComponent[];
}

/**
 * A component changed between the load and the save (double tap, a quit racing a confirm): the
 * conditional update matched no row, or the (session, seq) record already exists. Nothing was saved.
 */
export class ComponentChangedError extends Error {
  constructor(
    readonly sessionId: string,
    readonly seq: number,
  ) {
    super(`Component ${seq} of session ${sessionId} changed concurrently`);
    this.name = 'ComponentChangedError';
  }
}

/** The session is no longer ACTIVE: another request completed it (rolled back, nothing saved). */
export class SessionChangedError extends Error {
  constructor(readonly sessionId: string) {
    super(`Session ${sessionId} changed concurrently`);
    this.name = 'SessionChangedError';
  }
}

/** The batch already has an ACTIVE session (partial unique index, ADR-002). */
export class OpenSessionExistsError extends Error {
  constructor(readonly batchId: string) {
    super(`Batch ${batchId} already has an active session`);
    this.name = 'OpenSessionExistsError';
  }
}

const include = {
  components: { orderBy: { seq: 'asc' }, include: { record: { select: { result: true } } } },
} as const;
type Row = Prisma.WeighingSessionGetPayload<{ include: typeof include }>;

/**
 * Stores the WeighingSession aggregate with its components, and appends its audit events (and,
 * for a confirmation, its WeighingRecord) in the same transaction. Records and audit events are
 * insert-only (NFR-7): nothing here updates or deletes them, and the database refuses it (ADR-004).
 */
@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(sessionId: string): Promise<StoredSession | null> {
    const row = await this.prisma.weighingSession.findUnique({ where: { sessionId }, include });
    return row && toStored(row);
  }

  /** The batch's most recent session (ACTIVE if there is one, since only one can be). */
  async findLatestByBatch(batchId: string): Promise<StoredSession | null> {
    const row = await this.prisma.weighingSession.findFirst({
      where: { batchId },
      orderBy: [{ status: 'asc' }, { startedAt: 'desc' }], // ACTIVE sorts before COMPLETE
      include,
    });
    return row && toStored(row);
  }

  /** Session, components and the SESSION_STARTED event in one statement; refuses a 2nd open session. */
  async create(session: NewSession, event: SessionEvent): Promise<StoredSession> {
    try {
      const row = await this.prisma.weighingSession.create({
        data: {
          batchId: session.batchId,
          operatorId: session.operatorId,
          orderNo: session.batch.orderNo,
          machine: session.batch.machine,
          shade: session.batch.shade,
          startedAt: session.startedAt,
          components: { create: session.components.map(toComponentRow) },
          events: { create: [{ ...toEventRow(event), at: session.startedAt }] },
        },
        include,
      });
      return toStored(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new OpenSessionExistsError(session.batchId);
      }
      throw error;
    }
  }

  /** A resume: the (possibly new) operator, the aligned component states and the events, atomically. */
  async saveResume(
    session: StoredSession,
    operatorId: string,
    components: readonly SessionComponent[],
    events: readonly SessionEvent[],
    at: Date,
  ): Promise<StoredSession> {
    const before = new Map(session.components.map((c) => [c.seq, c.state]));
    const changed = components.filter((c) => before.get(c.seq) !== c.state);
    await this.prisma.$transaction([
      this.prisma.weighingSession.update({
        where: { sessionId: session.sessionId },
        data: { operatorId },
      }),
      ...changed.map((c) =>
        this.prisma.sessionComponent.update({
          // resume changes only the state
          where: { sessionId_seq: { sessionId: session.sessionId, seq: c.seq } },
          data: { state: c.state },
        }),
      ),
      this.prisma.auditEvent.createMany({
        data: events.map((e) => ({ ...toEventRow(e), sessionId: session.sessionId, at })),
      }),
    ]);
    return { ...session, operatorId, components: [...components] };
  }

  /**
   * Saves an operator command (bolt 010) in ONE transaction: the changed components, the optional
   * WeighingRecord and the events. Each component update is conditional on the state it was loaded
   * in, so a concurrent change rolls everything back with ComponentChangedError (double tap → 409).
   * The record and the events are only ever inserted (ADR-004).
   */
  async save(
    session: StoredSession,
    components: readonly SessionComponent[],
    events: readonly SessionEvent[],
    at: Date,
    record?: WeighingRecordDraft,
    completion?: CompletionChange,
  ): Promise<StoredSession> {
    const before = new Map(session.components.map((c) => [c.seq, c]));
    const changed = components.filter((c) => !sameComponent(before.get(c.seq), c));
    try {
      await this.prisma.$transaction(async (tx) => {
        for (const c of changed) {
          const { count } = await tx.sessionComponent.updateMany({
            where: { sessionId: session.sessionId, seq: c.seq, state: before.get(c.seq)!.state },
            data: componentChanges(c),
          });
          if (count !== 1) throw new ComponentChangedError(session.sessionId, c.seq);
        }
        if (record) await tx.weighingRecord.create({ data: record });
        if (completion) {
          const { count } = await tx.weighingSession.updateMany({
            where: { sessionId: session.sessionId, status: 'ACTIVE' },
            data: { status: 'COMPLETE', ...completionColumns(completion) },
          });
          if (count !== 1) throw new SessionChangedError(session.sessionId);
        }
        if (events.length > 0) {
          await tx.auditEvent.createMany({
            data: events.map((e) => ({ ...toEventRow(e), sessionId: session.sessionId, at })),
          });
        }
      });
    } catch (error) {
      if (
        record &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ComponentChangedError(session.sessionId, record.seq);
      }
      throw error;
    }
    return completion
      ? {
          ...session,
          status: 'COMPLETE',
          completedAt: completion.completedAt,
          writeBack: completion.writeBack,
          components: [...components],
        }
      : { ...session, components: [...components] };
  }

  /**
   * Explicit completion of a session whose components are all CONFIRMED (story 010): status,
   * completion time, the new write-back and SESSION_COMPLETED in one transaction, only if the
   * session is still ACTIVE. Returns false when another request completed it first.
   */
  async complete(
    session: StoredSession,
    completion: CompletionChange,
    event: SessionEvent,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.weighingSession.updateMany({
        where: { sessionId: session.sessionId, status: 'ACTIVE' },
        data: { status: 'COMPLETE', ...completionColumns(completion) },
      });
      if (count !== 1) return false;
      await tx.auditEvent.create({
        data: { ...toEventRow(event), sessionId: session.sessionId, at: completion.completedAt },
      });
      return true;
    });
  }

  /**
   * Saves one write-back attempt and its WRITE_BACK event (story 011), only if the write-back is
   * still PENDING at the attempt count it was read with: two Retries at once record one attempt.
   * Returns false when the other one won (the caller re-reads).
   */
  async saveWriteBackAttempt(
    sessionId: string,
    readAttempts: number,
    writeBack: WriteBack,
    event: SessionEvent,
    at: Date,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.weighingSession.updateMany({
        where: { sessionId, writeBackStatus: 'PENDING', writeBackAttempts: readAttempts },
        data: writeBackColumns(writeBack),
      });
      if (count !== 1) return false;
      await tx.auditEvent.create({ data: { ...toEventRow(event), sessionId, at } });
      return true;
    });
  }

  /** See openOvershootEpisode. */
  openOvershoot(sessionId: string, seq: number, event: SessionEvent, at: Date): Promise<boolean> {
    return openOvershootEpisode(this.prisma, sessionId, seq, event, at);
  }

  /**
   * Closes an overshoot episode and/or drops an override request on the live view's transition
   * (no event: model decision 2). Idempotent: only rows that still have them are touched.
   */
  async clearLiveState(
    sessionId: string,
    seq: number,
    what: { episode: boolean; request: boolean },
  ): Promise<void> {
    if (what.episode) {
      await this.prisma.sessionComponent.updateMany({
        where: { sessionId, seq, overshootStartedAt: { not: null } },
        data: { overshootStartedAt: null },
      });
    }
    if (what.request) {
      await this.prisma.sessionComponent.updateMany({
        where: { sessionId, seq, overrideRequestedAt: { not: null } },
        data: { overrideRequestedAt: null, overrideRequestedBy: null },
      });
    }
  }
}

/**
 * The live view's writes (bolt 012, model decision 2), only on transitions. Opening an overshoot
 * episode is conditional (only if none is open on the ACTIVE component), so several screens polling
 * at once still write ONE OVERSHOOT event per episode. Returns whether this call opened it.
 */
export async function openOvershootEpisode(
  prisma: PrismaService,
  sessionId: string,
  seq: number,
  event: SessionEvent,
  at: Date,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.sessionComponent.updateMany({
      where: { sessionId, seq, state: 'ACTIVE', overshootStartedAt: null },
      data: { overshootStartedAt: at },
    });
    if (count !== 1) return false;
    await tx.auditEvent.create({ data: { ...toEventRow(event), sessionId, at } });
    return true;
  });
}

function writeBackColumns(w: WriteBack) {
  return {
    writeBackStatus: w.status,
    idempotencyKey: w.idempotencyKey,
    writeBackAttempts: w.attempts,
    writeBackLastAttemptAt: w.lastAttemptAt,
    writeBackLastError: w.lastErrorCode,
    writeBackPostingId: w.postingId,
    writeBackConfirmedAt: w.confirmedAt,
  };
}

function completionColumns(c: CompletionChange) {
  return { completedAt: c.completedAt, ...writeBackColumns(c.writeBack) };
}

function sameComponent(a: SessionComponent | undefined, b: SessionComponent): boolean {
  return (
    a !== undefined &&
    a.state === b.state &&
    a.actualMg === b.actualMg &&
    a.verification.state === b.verification.state &&
    a.verification.scannedCode === b.verification.scannedCode &&
    a.verification.at?.getTime() === b.verification.at?.getTime() &&
    a.overshootStartedAt?.getTime() === b.overshootStartedAt?.getTime() &&
    a.overrideRequest?.requestedAt.getTime() === b.overrideRequest?.requestedAt.getTime() &&
    a.overrideRequest?.operatorId === b.overrideRequest?.operatorId
  );
}

/** The mutable working state of a component (the recipe snapshot never changes). */
function componentChanges(c: SessionComponent) {
  return {
    state: c.state,
    actualMg: c.actualMg,
    confirmedAt: c.confirmedAt,
    verification: c.verification.state,
    scannedCode: c.verification.scannedCode,
    verifiedAt: c.verification.at,
    overshootStartedAt: c.overshootStartedAt,
    overrideRequestedAt: c.overrideRequest?.requestedAt ?? null,
    overrideRequestedBy: c.overrideRequest?.operatorId ?? null,
  };
}

function toComponentRow(c: SessionComponent) {
  return {
    seq: c.seq,
    dyestuffCode: c.dyestuffCode,
    name: c.name,
    uom: c.uom,
    lotNo: c.lotNo,
    containerId: c.containerId,
    tareMg: c.tareMg,
    targetMg: c.targetMg,
    toleranceMg: c.toleranceMg,
    colour: c.colour,
    scaleId: c.scaleId,
    ...componentChanges(c),
  };
}

function toEventRow(event: SessionEvent) {
  return {
    type: event.type,
    operatorId: event.operatorId,
    payload: event.payload as Prisma.InputJsonValue,
  };
}

function toStored(row: Row): StoredSession {
  return {
    sessionId: row.sessionId,
    batchId: row.batchId,
    operatorId: row.operatorId,
    status: row.status,
    batch: { orderNo: row.orderNo, machine: row.machine, shade: row.shade },
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    writeBack:
      row.writeBackStatus && row.idempotencyKey
        ? {
            status: row.writeBackStatus,
            idempotencyKey: row.idempotencyKey,
            attempts: row.writeBackAttempts,
            lastAttemptAt: row.writeBackLastAttemptAt,
            lastErrorCode: row.writeBackLastError,
            postingId: row.writeBackPostingId,
            confirmedAt: row.writeBackConfirmedAt,
          }
        : null,
    components: row.components.map((c) => ({
      seq: c.seq,
      dyestuffCode: c.dyestuffCode,
      name: c.name,
      uom: c.uom,
      lotNo: c.lotNo,
      containerId: c.containerId,
      tareMg: c.tareMg,
      targetMg: c.targetMg,
      toleranceMg: c.toleranceMg,
      colour: c.colour,
      scaleId: c.scaleId,
      state: c.state,
      verification: { state: c.verification, scannedCode: c.scannedCode, at: c.verifiedAt },
      actualMg: c.actualMg,
      confirmedAt: c.confirmedAt,
      result: c.record?.result ?? null,
      overshootStartedAt: c.overshootStartedAt,
      overrideRequest:
        c.overrideRequestedAt && c.overrideRequestedBy
          ? { requestedAt: c.overrideRequestedAt, operatorId: c.overrideRequestedBy }
          : null,
    })),
  };
}
