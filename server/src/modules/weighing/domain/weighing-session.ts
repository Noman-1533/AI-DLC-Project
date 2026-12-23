/**
 * The WeighingSession aggregate (stories 001-003, bolt 007; 004-007, bolt 010). Pure: the
 * application layer loads and stores it, these functions decide. Invariant: while any component is
 * unconfirmed, exactly one is ACTIVE - the lowest seq not CONFIRMED - every lower seq is CONFIRMED
 * and every higher one PENDING; none is ACTIVE once all are CONFIRMED.
 */
import {
  buildRecord,
  type OverrideAuthorisation,
  type RecordContext,
  type WeighingRecordDraft,
  type WeighingResult,
} from './weighing-record';

export type SessionStatus = 'ACTIVE' | 'COMPLETE';
export type ComponentState = 'PENDING' | 'ACTIVE' | 'CONFIRMED';
export type SessionEventType =
  | 'SESSION_STARTED'
  | 'SESSION_RESUMED'
  | 'OPERATOR_CHANGE'
  | 'RETARE'
  | 'SCAN_VERIFIED'
  | 'SCAN_MISMATCH'
  | 'COMPONENT_CONFIRMED'
  | 'CONFIRM_BLOCKED'
  | 'ABANDON'
  | 'OVERSHOOT'
  | 'OVERRIDE_REQUESTED'
  | 'OVERRIDE_CANCELLED'
  | 'OVERRIDE'
  | 'OVERRIDE_REFUSED'
  | 'SESSION_COMPLETED'
  | 'WRITE_BACK'
  | 'TICKET'
  | 'TICKET_REPRINT';
export type VerificationState = 'UNVERIFIED' | 'VERIFIED' | 'MISMATCH';

/** The ACTIVE component's identity after the last verify scan (story 005). */
export interface Verification {
  state: VerificationState;
  scannedCode: string | null;
  at: Date | null;
}

export const UNVERIFIED: Verification = { state: 'UNVERIFIED', scannedCode: null, at: null };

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
  /** Recipe colour (bolt 010 decision 8); null for sessions started before it. */
  colour: string | null;
}

export interface SessionComponent extends RecipeLine {
  scaleId: string;
  state: ComponentState;
  verification: Verification;
  /** The confirmed net weight; null until CONFIRMED. */
  actualMg: number | null;
  confirmedAt: Date | null;
  /** The record's result once CONFIRMED (IN_TOLERANCE or OVERRIDDEN); null before. */
  result: WeighingResult | null;
  /** Start of the open overshoot episode (bolt 012); null when none is open. */
  overshootStartedAt: Date | null;
  /** "OVERRIDE REQUESTED — AWAITING SUPERVISOR" (story 009 AC6); null when none. */
  overrideRequest: OverrideRequest | null;
}

export interface OverrideRequest {
  requestedAt: Date;
  operatorId: string;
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
      verification: UNVERIFIED,
      actualMg: null,
      confirmedAt: null,
      result: null,
      overshootStartedAt: null,
      overrideRequest: null,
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

/** The result of a successful confirmation (story 006): new component states, record and event. */
export interface Confirmation {
  components: SessionComponent[];
  record: WeighingRecordDraft;
  event: SessionEvent;
  /** The component that became ACTIVE, or null when every component is now CONFIRMED. */
  next: SessionComponent | null;
}

/**
 * Confirms the ACTIVE component `seq` with the server-read weight. The caller has already checked
 * sequence, container, identity and tolerance (component-command-policy); this records the result
 * and moves the sequence on (D-03): the next PENDING component becomes ACTIVE.
 */
export function confirmComponent(
  components: readonly SessionComponent[],
  seq: number,
  reading: { weightMg: number; stable: boolean },
  context: RecordContext,
  override: OverrideAuthorisation | null = null,
): Confirmation {
  const current = components.find((c) => c.seq === seq);
  if (current?.state !== 'ACTIVE') throw new Error(`Component ${seq} is not the active one`);
  const record = buildRecord(current, reading, context, override);
  const confirmed = components.map((c) =>
    c.seq === seq
      ? {
          ...c,
          state: 'CONFIRMED' as const,
          actualMg: reading.weightMg,
          confirmedAt: context.confirmedAt,
          result: record.result,
          overshootStartedAt: null,
          overrideRequest: null,
        }
      : c,
  );
  const aligned = alignStates(confirmed);
  const next = activeComponent(aligned);
  return {
    components: aligned,
    record,
    next,
    event: {
      type: 'COMPONENT_CONFIRMED',
      operatorId: context.operatorId,
      payload: {
        seq,
        recordId: record.recordId,
        actualMg: reading.weightMg,
        result: record.result,
        nextActiveSeq: next?.seq ?? null,
      },
    },
  };
}

/** Sets the verification of component `seq` (verify scan; reset by a quit). */
export function withVerification(
  components: readonly SessionComponent[],
  seq: number,
  verification: Verification,
): SessionComponent[] {
  return components.map((c) => (c.seq === seq ? { ...c, verification } : c));
}

/**
 * Quit (story 007, model decision 4): the component stays ACTIVE and its weight is discarded; only
 * its verification is reset. The ABANDON event logs the weight that was on the scale, or null.
 */
export function abandonComponent(
  components: readonly SessionComponent[],
  seq: number,
  discardedMg: number | null,
  operatorId: string,
): { components: SessionComponent[]; event: SessionEvent } {
  return {
    components: withCleared(withVerification(components, seq, UNVERIFIED), seq),
    event: { type: 'ABANDON', operatorId, payload: { seq, discardedMg } },
  };
}

/**
 * Closes the component's overshoot episode and drops its override request (bolt 012): on a
 * re-tare or a quit, and when the weight has left the over state.
 */
export function withCleared(
  components: readonly SessionComponent[],
  seq: number,
  what: { episode?: boolean; request?: boolean } = { episode: true, request: true },
): SessionComponent[] {
  return components.map((c) =>
    c.seq === seq
      ? {
          ...c,
          overshootStartedAt: what.episode ? null : c.overshootStartedAt,
          overrideRequest: what.request ? null : c.overrideRequest,
        }
      : c,
  );
}

/** Sets (or clears) the override request of component `seq` (story 009 AC6). */
export function withOverrideRequest(
  components: readonly SessionComponent[],
  seq: number,
  request: OverrideRequest | null,
): SessionComponent[] {
  return components.map((c) => (c.seq === seq ? { ...c, overrideRequest: request } : c));
}

/**
 * What the live view must change for the active component, given the server's evaluation
 * (story 008 AC6, model decision 2): open an episode on the first OVER reading, close it when the
 * reading is no longer OVER, and drop an override request once the weight is back in the band.
 * An offline reading (zone null) changes nothing.
 */
export function liveTransition(
  component: Pick<SessionComponent, 'overshootStartedAt' | 'overrideRequest'>,
  zone: 'UNDER' | 'NEAR' | 'OK' | 'OVER' | null,
): { openEpisode: boolean; closeEpisode: boolean; dropRequest: boolean } {
  if (zone === null) return { openEpisode: false, closeEpisode: false, dropRequest: false };
  const over = zone === 'OVER';
  return {
    openEpisode: over && component.overshootStartedAt === null,
    closeEpisode: !over && component.overshootStartedAt !== null,
    dropRequest: zone === 'OK' && component.overrideRequest !== null,
  };
}

/**
 * A supervisor override (story 009, ADR-005): the confirmation with result OVERRIDDEN, plus the
 * OVERRIDE event carrying the authorisation. The caller has checked sequence, reason, container,
 * identity, applicability and the PIN. Never takes or returns a PIN.
 */
export function overrideComponent(
  components: readonly SessionComponent[],
  seq: number,
  reading: { weightMg: number; stable: boolean },
  context: RecordContext,
  authorisation: OverrideAuthorisation,
  surplus: { surplusMg: number },
): Confirmation & { overrideEvent: SessionEvent } {
  const confirmation = confirmComponent(components, seq, reading, context, authorisation);
  return {
    ...confirmation,
    overrideEvent: {
      type: 'OVERRIDE',
      operatorId: context.operatorId,
      payload: {
        seq,
        recordId: confirmation.record.recordId,
        supervisorId: authorisation.supervisorId,
        reason: authorisation.reason,
        actualMg: reading.weightMg,
        surplusMg: surplus.surplusMg,
      },
    },
  };
}
