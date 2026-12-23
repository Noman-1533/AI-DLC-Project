/**
 * Batch completion and write-back (stories 010-011, ADR-006). Pure: integer mg only (NFR-6).
 * The consumption body is built ONLY from the immutable records, so every attempt sends the same
 * body with the same Idempotency-Key and OrgaTEX replays instead of storing twice (NFR-5).
 */
import type { WeighingRecordDraft } from './weighing-record';
import type { SessionComponent, SessionEvent } from './weighing-session';

export type WriteBackStatus = 'PENDING' | 'CONFIRMED';

/** The session's write-back to OrgaTEX (ADR-006). */
export interface WriteBack {
  status: WriteBackStatus;
  idempotencyKey: string;
  attempts: number;
  lastAttemptAt: Date | null;
  lastErrorCode: string | null;
  postingId: string | null;
  /** OrgaTEX's receivedAt: the "server-confirmed time" (FR-17 AC4). */
  confirmedAt: Date | null;
}

export interface CompletionSummary {
  componentsWeighed: number;
  componentCount: number;
  /** false when any record is OVERRIDDEN (FR-16 AC4, BR-13). */
  allWithinTolerance: boolean;
  totalDispensedMg: number;
  startedAt: Date;
  completedAt: Date;
  elapsedMs: number;
}

/** The bolt 002 consumption contract (training, A-02). */
export interface ConsumptionBody {
  sessionId: string;
  operator: string;
  completedAt: string;
  lines: {
    seq: number;
    dyestuffCode: string;
    lotNo: string;
    targetMg: number;
    actualMg: number;
    uom: 'g' | 'kg';
    scaleId: string;
    result: 'IN_TOLERANCE' | 'OVERRIDDEN';
  }[];
}

/** FR-16: a session completes only when every component is CONFIRMED. */
export function canComplete(components: readonly Pick<SessionComponent, 'state'>[]): boolean {
  return components.length > 0 && components.every((c) => c.state === 'CONFIRMED');
}

export function confirmedCount(components: readonly Pick<SessionComponent, 'state'>[]): number {
  return components.filter((c) => c.state === 'CONFIRMED').length;
}

/** Story 010: the completion summary, from the records (the immutable proof). */
export function completionSummary(
  session: { startedAt: Date; completedAt: Date; componentCount: number },
  records: readonly Pick<WeighingRecordDraft, 'actualMg' | 'result'>[],
): CompletionSummary {
  return {
    componentsWeighed: records.length,
    componentCount: session.componentCount,
    allWithinTolerance: records.every((r) => r.result === 'IN_TOLERANCE'),
    totalDispensedMg: records.reduce((sum, r) => sum + r.actualMg, 0),
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    elapsedMs: session.completedAt.getTime() - session.startedAt.getTime(),
  };
}

/**
 * The write-back body: one line per record in seq order. Deterministic (ADR-006 point 3): the
 * same session always gives the same body. `uom` comes from the session's component snapshot.
 */
export function consumptionBody(
  session: { sessionId: string; operatorId: string; completedAt: Date },
  components: readonly Pick<SessionComponent, 'seq' | 'uom'>[],
  records: readonly WeighingRecordDraft[],
): ConsumptionBody {
  const uomOf = new Map(components.map((c) => [c.seq, c.uom]));
  return {
    sessionId: session.sessionId,
    operator: session.operatorId,
    completedAt: session.completedAt.toISOString(),
    lines: [...records]
      .sort((a, b) => a.seq - b.seq)
      .map((r) => ({
        seq: r.seq,
        dyestuffCode: r.dyestuffCode,
        lotNo: r.lotNo,
        targetMg: r.targetMg,
        actualMg: r.actualMg,
        uom: uomOf.get(r.seq) === 'kg' ? 'kg' : 'g',
        scaleId: r.scaleId,
        result: r.result,
      })),
  };
}

/** A new write-back, created in the completing transaction (ADR-006 point 1). */
export function newWriteBack(idempotencyKey: string): WriteBack {
  return {
    status: 'PENDING',
    idempotencyKey,
    attempts: 0,
    lastAttemptAt: null,
    lastErrorCode: null,
    postingId: null,
    confirmedAt: null,
  };
}

export type WriteBackOutcome =
  { ok: true; postingId: string; receivedAt: Date } | { ok: false; errorCode: string };

/**
 * One attempt's effect (story 011): the next write-back state and its WRITE_BACK event. PENDING
 * moves to CONFIRMED on success; a failure stays PENDING with its code. Never leaves CONFIRMED.
 */
export function writeBackAttempted(
  current: WriteBack,
  outcome: WriteBackOutcome,
  at: Date,
  operatorId: string,
): { writeBack: WriteBack; event: SessionEvent } {
  if (current.status === 'CONFIRMED') throw new Error('The write-back is already CONFIRMED');
  const attempt = current.attempts + 1;
  const writeBack: WriteBack = outcome.ok
    ? {
        ...current,
        status: 'CONFIRMED',
        attempts: attempt,
        lastAttemptAt: at,
        lastErrorCode: null,
        postingId: outcome.postingId,
        confirmedAt: outcome.receivedAt,
      }
    : { ...current, attempts: attempt, lastAttemptAt: at, lastErrorCode: outcome.errorCode };
  return {
    writeBack,
    event: {
      type: 'WRITE_BACK',
      operatorId,
      payload: outcome.ok
        ? { attempt, outcome: 'CONFIRMED', postingId: outcome.postingId }
        : { attempt, outcome: 'FAILED', errorCode: outcome.errorCode },
    },
  };
}

/** The SESSION_COMPLETED event (story 010). */
export function completedEvent(
  summary: CompletionSummary,
  idempotencyKey: string,
  operatorId: string,
): SessionEvent {
  return {
    type: 'SESSION_COMPLETED',
    operatorId,
    payload: {
      totalDispensedMg: summary.totalDispensedMg,
      componentCount: summary.componentCount,
      allWithinTolerance: summary.allWithinTolerance,
      idempotencyKey,
    },
  };
}
