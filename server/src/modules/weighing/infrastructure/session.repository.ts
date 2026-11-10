import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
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
}

export interface NewSession {
  batchId: string;
  operatorId: string;
  batch: { orderNo: string; machine: string; shade: string };
  startedAt: Date;
  components: SessionComponent[];
}

/** The batch already has an ACTIVE session (partial unique index, ADR-002). */
export class OpenSessionExistsError extends Error {
  constructor(readonly batchId: string) {
    super(`Batch ${batchId} already has an active session`);
    this.name = 'OpenSessionExistsError';
  }
}

const include = { components: { orderBy: { seq: 'asc' } } } as const;
type Row = Prisma.WeighingSessionGetPayload<{ include: typeof include }>;

/**
 * Stores the WeighingSession aggregate with its components, and appends its audit events in the
 * same transaction. Audit events are insert-only (NFR-7): nothing here updates or deletes them.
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
          components: { create: session.components },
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
      scaleId: c.scaleId,
      state: c.state,
    })),
  };
}
