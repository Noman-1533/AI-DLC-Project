/**
 * Override applicability and recovery actions (stories 008 and 009; ADR-005, D-08). Pure.
 * Overshoot is blocked and recovered by the operator; a supervisor may override a weight on either
 * side of the band, never a reading out of range, an offline scale, a wrong dyestuff or a line
 * without a container.
 */
import type { Evaluation } from './weight-evaluation';

/** What the operator can do about an overshoot (story 008 AC4). */
export type RecoveryAction = 'REMOVE_MATERIAL' | 'RETARE' | 'QUIT' | 'SUPERVISOR_OVERRIDE';

/** True when a supervisor override may confirm this evaluation's reading. */
export function overrideAvailable(e: Pick<Evaluation, 'zone' | 'blockedBy'>): boolean {
  return e.blockedBy === 'OVER_TOLERANCE' || e.blockedBy === 'UNDER_TOLERANCE';
}

/** The recovery actions while OVER; none otherwise. The override is listed only when available. */
export function recoveryActions(e: Pick<Evaluation, 'zone' | 'blockedBy'>): RecoveryAction[] {
  if (e.zone !== 'OVER') return [];
  const actions: RecoveryAction[] = ['REMOVE_MATERIAL', 'RETARE', 'QUIT'];
  if (overrideAvailable(e)) actions.push('SUPERVISOR_OVERRIDE');
  return actions;
}

export type OverrideDecision = 'APPLICABLE' | 'OUT_OF_RANGE' | 'NOT_APPLICABLE';

/**
 * At override time, on the server's fresh reading (container and identity already checked):
 * out of range → 422; within tolerance (or offline) → 409 not applicable; else applicable.
 */
export function overrideDecision(e: Pick<Evaluation, 'zone' | 'blockedBy'>): OverrideDecision {
  if (e.blockedBy === 'OUT_OF_RANGE') return 'OUT_OF_RANGE';
  return overrideAvailable(e) ? 'APPLICABLE' : 'NOT_APPLICABLE';
}
