import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error';
import { AuditEventRepository } from '../infrastructure/audit-event.repository';
import { SessionRepository } from '../infrastructure/session.repository';
import { WeighingRecordRepository } from '../infrastructure/weighing-record.repository';

export interface HistoryRecordView {
  recordId: string;
  sessionId: string;
  batchId: string;
  seq: number;
  dyestuffCode: string;
  name: string;
  lotNo: string;
  containerId: string;
  tareMg: number;
  scaleId: string;
  actualMg: number;
  targetMg: number;
  tolMinMg: number;
  tolMaxMg: number;
  result: 'IN_TOLERANCE' | 'OVERRIDDEN';
  stable: boolean;
  operator: { operatorId: string; name: string; shift: string };
  supervisor: { supervisorId: string; name: string } | null;
  overrideReason: string | null;
  confirmedAt: string;
}

export interface AuditEventView {
  eventId: string;
  type: string;
  operatorId: string;
  at: string;
  payload: unknown;
}

/**
 * Story 012 (FR-19, Workbook Step 25): a batch's weighing history and a session's audit trail.
 * Read only: there is no update or delete anywhere, and the database refuses both (ADR-004).
 */
@Injectable()
export class HistoryService {
  constructor(
    private readonly records: WeighingRecordRepository,
    private readonly events: AuditEventRepository,
    private readonly sessions: SessionRepository,
  ) {}

  /** Every record of the batch with its snapshots; `{ items: [] }` when never weighed. */
  async recordsForBatch(batchId: string): Promise<{ items: HistoryRecordView[] }> {
    const rows = await this.records.findByBatch(batchId);
    return {
      items: rows.map((r) => ({
        recordId: r.recordId,
        sessionId: r.sessionId,
        batchId: r.batchId,
        seq: r.seq,
        dyestuffCode: r.dyestuffCode,
        name: r.name,
        lotNo: r.lotNo,
        containerId: r.containerId,
        tareMg: r.tareMg,
        scaleId: r.scaleId,
        actualMg: r.actualMg,
        targetMg: r.targetMg,
        tolMinMg: r.tolMinMg,
        tolMaxMg: r.tolMaxMg,
        result: r.result,
        stable: r.stable,
        operator: r.operator,
        supervisor: r.supervisor,
        overrideReason: r.overrideReason,
        confirmedAt: r.confirmedAt.toISOString(),
      })),
    };
  }

  /** The session's events, oldest first, each with operator and time (payloads as stored). */
  async auditTrail(sessionId: string): Promise<{ items: AuditEventView[] }> {
    if (!(await this.sessions.findById(sessionId))) {
      throw new DomainError('SESSION_NOT_FOUND', 'Session not found', { sessionId });
    }
    const rows = await this.events.listBySession(sessionId);
    return { items: rows.map((e) => ({ ...e, at: e.at.toISOString() })) };
  }
}
