/**
 * The WeighingSession aggregate (stories 001-003; ddd-01-domain-model). Pure: the application layer
 * loads and stores it, these functions decide. Invariant: while ACTIVE, exactly one component is
 * ACTIVE - the lowest seq not CONFIRMED - every lower seq is CONFIRMED and every higher one PENDING.
 */

export type SessionStatus = 'ACTIVE' | 'COMPLETE';
export type ComponentState = 'PENDING' | 'ACTIVE' | 'CONFIRMED';
export type SessionEventType = 'SESSION_STARTED' | 'SESSION_RESUMED' | 'OPERATOR_CHANGE';

/** A station-recipe line as copied into the session at start (ADR-003). */
export interface RecipeLine {
  seq: number;
  dyestuffCode: string;
  name: string;
  uom: string;
  lotNo: string;
  containerId: string | null;
  tareMg: number | null;
  targetMg: number;
  toleranceMg: number;
}

export interface SessionComponent extends RecipeLine {
  scaleId: string;
  state: ComponentState;
}

export interface SessionEvent {
  type: SessionEventType;
  operatorId: string;
  payload: Record<string, unknown>;
}

/** What starting a batch does, given the batch's latest session (story 001). */
export type StartDecision = 'create' | 'resume' | 'refuse';

export function decideStart(latest: { status: SessionStatus } | null): StartDecision {
  if (latest === null) return 'create';
  return latest.status === 'ACTIVE' ? 'resume' : 'refuse';
}

/** A new session's components: in recipe order, seq 1 ACTIVE, the rest PENDING; scale per line. */
export function startComponents(
  lines: readonly RecipeLine[],
  scaleFor: (line: RecipeLine) => string,
): SessionComponent[] {
  if (lines.length === 0) throw new Error('A session needs at least one recipe line');
  return [...lines]
    .sort((a, b) => a.seq - b.seq)
    .map((line, i) => ({
      ...line,
      scaleId: scaleFor(line),
      state: i === 0 ? 'ACTIVE' : 'PENDING',
    }));
}

/** The component being weighed now, or null when every one is confirmed. */
export function activeComponent(components: readonly SessionComponent[]): SessionComponent | null {
  return [...components].sort((a, b) => a.seq - b.seq).find((c) => c.state !== 'CONFIRMED') ?? null;
}

/**
 * Restores the invariant from the stored confirmations (resume, NFR-4): the first unconfirmed
 * component becomes ACTIVE, later ones PENDING. A confirmation after an unconfirmed line would
 * break the strict sequence (D-03) and is refused.
 */
export function alignStates(components: readonly SessionComponent[]): SessionComponent[] {
  const sorted = [...components].sort((a, b) => a.seq - b.seq);
  let activeSeen = false;
  return sorted.map((c) => {
    if (c.state === 'CONFIRMED') {
      if (activeSeen) throw new Error(`Component ${c.seq} is confirmed after an unconfirmed one`);
      return c;
    }
    const state: ComponentState = activeSeen ? 'PENDING' : 'ACTIVE';
    activeSeen = true;
    return { ...c, state };
  });
}

/** The events a resume records: always SESSION_RESUMED; OPERATOR_CHANGE when someone else resumes. */
export function resumeEvents(
  previousOperatorId: string,
  operatorId: string,
  components: readonly SessionComponent[],
): SessionEvent[] {
  const active = activeComponent(components);
  const events: SessionEvent[] = [];
  if (previousOperatorId !== operatorId) {
    events.push({
      type: 'OPERATOR_CHANGE',
      operatorId,
      payload: { fromOperatorId: previousOperatorId, toOperatorId: operatorId },
    });
  }
  events.push({
    type: 'SESSION_RESUMED',
    operatorId,
    payload: {
      activeSeq: active?.seq ?? null,
      confirmedSeqs: components.filter((c) => c.state === 'CONFIRMED').map((c) => c.seq),
    },
  });
  return events;
}
