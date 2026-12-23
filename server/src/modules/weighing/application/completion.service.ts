import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { DomainError } from '../../../shared/errors/domain-error';
import { ORGATEX_GATEWAY, type OrgatexGateway } from '../../orgatex-gateway/orgatex.gateway';
import {
  canComplete,
  completedEvent,
  completionSummary,
  confirmedCount,
  consumptionBody,
  newWriteBack,
  writeBackAttempted,
  type WriteBack,
  type WriteBackOutcome,
} from '../domain/completion-policy';
import type { WeighingRecordDraft } from '../domain/weighing-record';
import type { SessionEvent } from '../domain/weighing-session';
import { OperatorRepository } from '../infrastructure/operator.repository';
import {
  SessionRepository,
  type CompletionChange,
  type StoredSession,
} from '../infrastructure/session.repository';
import { WeighingRecordRepository } from '../infrastructure/weighing-record.repository';

export interface WriteBackView {
  status: 'PENDING' | 'CONFIRMED';
  idempotencyKey: string;
  attempts: number;
  lastAttemptAt: string | null;
  lastErrorCode: string | null;
  postingId: string | null;
  /** OrgaTEX's receivedAt ("Written to OrgaTEX · CONFIRMED hh:mm:ss", FR-17 AC4). */
  confirmedAt: string | null;
}

export interface CompletionView {
  sessionId: string;
  batchId: string;
  summary: {
    componentsWeighed: number;
    componentCount: number;
    allWithinTolerance: boolean;
    totalDispensedMg: number;
    startedAt: string;
    completedAt: string;
    elapsedMs: number;
    operator: { operatorId: string; name: string; shift: string };
  };
  writeBack: WriteBackView;
}

/**
 * Batch completion and the OrgaTEX write-back (stories 010-011, ADR-006). Completion is prepared
 * here and committed with the last confirmation; the write-back attempt runs AFTER the commit,
 * with the session's one Idempotency-Key and a body built from the records. A failure is a state
 * (PENDING), never an HTTP error; Retry is manual.
 */
@Injectable()
export class CompletionService {
  private readonly logger = new Logger(CompletionService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly records: WeighingRecordRepository,
    private readonly operators: OperatorRepository,
    @Inject(ORGATEX_GATEWAY) private readonly orgatex: OrgatexGateway,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * The completion to commit with the LAST confirmation (ADR-006 point 1): a new write-back with a
   * new key, and the SESSION_COMPLETED event. `newRecord` is the record of that confirmation.
   */
  async prepare(
    session: StoredSession,
    componentCount: number,
    newRecord: WeighingRecordDraft,
    completedAt: Date,
  ): Promise<{ change: CompletionChange; event: SessionEvent }> {
    const records = [...(await this.records.findBySession(session.sessionId)), newRecord];
    const writeBack = newWriteBack(randomUUID());
    const summary = completionSummary(
      { startedAt: session.startedAt, completedAt, componentCount },
      records,
    );
    return {
      change: { completedAt, writeBack },
      event: completedEvent(summary, writeBack.idempotencyKey, session.operatorId),
    };
  }

  /** After the completing commit: the first write-back attempt, then the completion view. */
  async afterCommit(session: StoredSession): Promise<CompletionView> {
    const writeBack = await this.attempt(session);
    return this.view({ ...session, writeBack });
  }

  /**
   * Story 010, explicit: `409 BATCH_INCOMPLETE` unless every component is CONFIRMED; idempotent
   * when already COMPLETE (same answer, nothing written); otherwise complete, then attempt.
   */
  async complete(sessionId: string): Promise<CompletionView> {
    const session = await this.load(sessionId);
    if (session.status === 'COMPLETE') return this.view(session);
    if (!canComplete(session.components)) {
      throw new DomainError('BATCH_INCOMPLETE', 'Not every component is confirmed', {
        sessionId,
        confirmed: confirmedCount(session.components),
        componentCount: session.components.length,
      });
    }
    const completedAt = new Date(this.clock.now());
    const records = await this.records.findBySession(sessionId);
    const writeBack = newWriteBack(randomUUID());
    const summary = completionSummary(
      { startedAt: session.startedAt, completedAt, componentCount: session.components.length },
      records,
    );
    const done = await this.sessions.complete(
      session,
      { completedAt, writeBack },
      completedEvent(summary, writeBack.idempotencyKey, session.operatorId),
    );
    if (!done) return this.view(await this.load(sessionId)); // completed by another request
    this.logger.log(`Batch completed: ${session.batchId} (${summary.totalDispensedMg} mg)`);
    return this.afterCommit({ ...session, status: 'COMPLETE', completedAt, writeBack });
  }

  /** Story 011: Retry. PENDING → one attempt; CONFIRMED → no call, the same state. */
  async retry(sessionId: string): Promise<WriteBackView> {
    const session = await this.load(sessionId);
    if (session.status !== 'COMPLETE' || !session.writeBack) throw notComplete(session);
    return writeBackView(await this.attempt(session));
  }

  async summary(sessionId: string): Promise<CompletionView> {
    const session = await this.load(sessionId);
    if (session.status !== 'COMPLETE' || !session.writeBack) throw notComplete(session);
    return this.view(session);
  }

  /** One write-back attempt (never inside a transaction); returns the write-back now stored. */
  private async attempt(session: StoredSession): Promise<WriteBack> {
    const current = session.writeBack!;
    if (current.status === 'CONFIRMED') return current;
    const records = await this.records.findBySession(session.sessionId);
    const body = consumptionBody(
      {
        sessionId: session.sessionId,
        operatorId: session.operatorId,
        completedAt: session.completedAt!,
      },
      session.components,
      records,
    );
    let outcome: WriteBackOutcome;
    try {
      const receipt = await this.orgatex.postConsumption(
        session.batchId,
        current.idempotencyKey,
        body,
      );
      outcome = {
        ok: true,
        postingId: receipt.postingId,
        receivedAt: new Date(receipt.receivedAt),
      };
    } catch (error) {
      const errorCode = error instanceof DomainError ? error.code : 'ORGATEX_UNAVAILABLE';
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Write-back failed: ${session.batchId} attempt ${current.attempts + 1} ` +
          `key ${current.idempotencyKey}: ${errorCode} (${detail})`,
      );
      outcome = { ok: false, errorCode };
    }
    const at = new Date(this.clock.now());
    const next = writeBackAttempted(current, outcome, at, session.operatorId);
    const saved = await this.sessions.saveWriteBackAttempt(
      session.sessionId,
      current.attempts,
      next.writeBack,
      next.event,
      at,
    );
    if (!saved) return (await this.load(session.sessionId)).writeBack!; // another Retry won
    if (outcome.ok) {
      this.logger.log(
        `Write-back confirmed: ${session.batchId} attempt ${next.writeBack.attempts} ` +
          `posting ${outcome.postingId}`,
      );
    }
    return next.writeBack;
  }

  private async view(session: StoredSession): Promise<CompletionView> {
    const records = await this.records.findBySession(session.sessionId);
    const operator = (await this.operators.findById(session.operatorId))!; // FK
    const summary = completionSummary(
      {
        startedAt: session.startedAt,
        completedAt: session.completedAt!,
        componentCount: session.components.length,
      },
      records,
    );
    return {
      sessionId: session.sessionId,
      batchId: session.batchId,
      summary: {
        ...summary,
        startedAt: summary.startedAt.toISOString(),
        completedAt: summary.completedAt.toISOString(),
        operator: { operatorId: operator.operatorId, name: operator.name, shift: operator.shift },
      },
      writeBack: writeBackView(session.writeBack!),
    };
  }

  private async load(sessionId: string): Promise<StoredSession> {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new DomainError('SESSION_NOT_FOUND', 'Session not found', { sessionId });
    return session;
  }
}

export function writeBackView(w: WriteBack): WriteBackView {
  return {
    status: w.status,
    idempotencyKey: w.idempotencyKey,
    attempts: w.attempts,
    lastAttemptAt: w.lastAttemptAt?.toISOString() ?? null,
    lastErrorCode: w.lastErrorCode,
    postingId: w.postingId,
    confirmedAt: w.confirmedAt?.toISOString() ?? null,
  };
}

function notComplete(session: StoredSession): DomainError {
  return new DomainError('SESSION_NOT_COMPLETE', 'The session is not complete', {
    sessionId: session.sessionId,
    status: session.status,
  });
}
