import type { ScaleSelection } from '../domain/scale-selection';
import { activeComponent, type ComponentState } from '../domain/weighing-session';
import type { OperatorRecord } from '../infrastructure/operator.repository';
import type { StoredSession } from '../infrastructure/session.repository';

export interface SessionComponentView {
  seq: number;
  dyestuffCode: string;
  name: string;
  uom: string;
  lotNo: string;
  containerId: string | null;
  tareMg: number | null;
  targetMg: number;
  toleranceMg: number;
  minMg: number;
  maxMg: number;
  scale: { scaleId: string; label: string; uom: string };
  state: ComponentState;
}

/** What the station shows for a session (top bar, rail, active component). */
export interface SessionView {
  sessionId: string;
  batchId: string;
  status: StoredSession['status'];
  isResume: boolean;
  batch: { batchId: string; orderNo: string; machine: string; shade: string };
  operator: { operatorId: string; name: string; shift: string };
  startedAt: string;
  activeSeq: number | null;
  components: SessionComponentView[];
}

export function toSessionView(
  session: StoredSession,
  operator: OperatorRecord,
  scales: Map<string, ScaleSelection>,
  isResume: boolean,
): SessionView {
  return {
    sessionId: session.sessionId,
    batchId: session.batchId,
    status: session.status,
    isResume,
    batch: { batchId: session.batchId, ...session.batch },
    operator: { operatorId: operator.operatorId, name: operator.name, shift: operator.shift },
    startedAt: session.startedAt.toISOString(),
    activeSeq: activeComponent(session.components)?.seq ?? null,
    components: session.components.map((c) => {
      const scale = scales.get(c.scaleId);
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
        minMg: c.targetMg - c.toleranceMg,
        maxMg: c.targetMg + c.toleranceMg,
        scale: { scaleId: c.scaleId, label: scale?.label ?? c.scaleId, uom: scale?.uom ?? c.uom },
        state: c.state,
      };
    }),
  };
}
