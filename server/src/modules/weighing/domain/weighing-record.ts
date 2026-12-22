/**
 * The WeighingRecord (story 006, FR-13): the immutable proof of one confirmed component. Every
 * field is a snapshot taken at confirmation, from the session's own recipe copy (ADR-003), so the
 * record never changes when a master record does. Insert-only (NFR-7, ADR-004). Integer mg (NFR-6).
 */
import type { SessionComponent } from './weighing-session';

/** IN_TOLERANCE only for now; OVERRIDDEN arrives with bolt 012. */
export type WeighingResult = 'IN_TOLERANCE';

export interface WeighingRecordDraft {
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
  result: WeighingResult;
  /** The reading's stability flag; it does not gate confirmation (T-05, model decision 7). */
  stable: boolean;
  operatorId: string;
  confirmedAt: Date;
}

/** Who, where and when: everything the record needs that the component does not hold. */
export interface RecordContext {
  recordId: string;
  sessionId: string;
  batchId: string;
  operatorId: string;
  confirmedAt: Date;
}

export function buildRecord(
  component: SessionComponent,
  reading: { weightMg: number; stable: boolean },
  context: RecordContext,
): WeighingRecordDraft {
  if (component.containerId === null || component.tareMg === null) {
    throw new Error(`Component ${component.seq} has no container: it cannot be recorded`);
  }
  return {
    recordId: context.recordId,
    sessionId: context.sessionId,
    batchId: context.batchId,
    seq: component.seq,
    dyestuffCode: component.dyestuffCode,
    name: component.name,
    lotNo: component.lotNo,
    containerId: component.containerId,
    tareMg: component.tareMg,
    scaleId: component.scaleId,
    actualMg: reading.weightMg,
    targetMg: component.targetMg,
    tolMinMg: component.targetMg - component.toleranceMg,
    tolMaxMg: component.targetMg + component.toleranceMg,
    result: 'IN_TOLERANCE',
    stable: reading.stable,
    operatorId: context.operatorId,
    confirmedAt: context.confirmedAt,
  };
}
