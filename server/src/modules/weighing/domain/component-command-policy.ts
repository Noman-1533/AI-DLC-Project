/**
 * ComponentCommandPolicy (bolt 010, ddd-01 "Command rules"): the checks every operator command on
 * a component runs before anything is read or written. Pure: refusals are returned as values, and
 * the application layer turns them into DomainErrors.
 */
import type { SessionComponent, SessionStatus, Verification } from './weighing-session';

export type SequenceRefusalCode =
  'SESSION_NOT_ACTIVE' | 'COMPONENT_NOT_FOUND' | 'ALREADY_CONFIRMED' | 'OUT_OF_SEQUENCE';

export type SequenceCheck =
  | { ok: true; component: SessionComponent }
  | { ok: false; code: SequenceRefusalCode; activeSeq: number | null };

/**
 * The common sequence checks, in order (re-tare, verify, confirm, quit): the session must be ACTIVE,
 * the seq must exist, must not be CONFIRMED (double tap, re-tare after confirm) and must be the
 * ACTIVE one (D-03, story 007 AC2).
 */
export function checkSequence(
  session: { status: SessionStatus; components: readonly SessionComponent[] },
  seq: number,
): SequenceCheck {
  const active = session.components.find((c) => c.state === 'ACTIVE') ?? null;
  const activeSeq = active?.seq ?? null;
  if (session.status !== 'ACTIVE') return { ok: false, code: 'SESSION_NOT_ACTIVE', activeSeq };
  const component = session.components.find((c) => c.seq === seq);
  if (!component) return { ok: false, code: 'COMPONENT_NOT_FOUND', activeSeq };
  if (component.state === 'CONFIRMED') return { ok: false, code: 'ALREADY_CONFIRMED', activeSeq };
  if (component.state !== 'ACTIVE') return { ok: false, code: 'OUT_OF_SEQUENCE', activeSeq };
  return { ok: true, component };
}

export type IdentityBlock = 'IDENTITY_MISMATCH' | 'IDENTITY_NOT_VERIFIED';

/**
 * IdentityPolicy (D-09, model decision 2): a MISMATCH always blocks; an UNVERIFIED component blocks
 * only when the station requires a dyestuff scan.
 */
export function identityBlock(
  verification: Verification,
  requireDyestuffScan: boolean,
): IdentityBlock | null {
  if (verification.state === 'MISMATCH') return 'IDENTITY_MISMATCH';
  if (verification.state === 'UNVERIFIED' && requireDyestuffScan) return 'IDENTITY_NOT_VERIFIED';
  return null;
}

export type ScanOutcome = 'VERIFIED' | 'MISMATCH' | 'NOT_A_DYESTUFF_CODE';

/**
 * Story 005: what a scanned code means for the active component. Codes are compared exactly after
 * trimming. A known batch id is not a dyestuff scan and changes nothing (edge case).
 */
export function scanOutcome(
  expectedCode: string,
  scannedCode: string,
  isBatchId: (code: string) => boolean,
): ScanOutcome {
  const code = scannedCode.trim();
  if (isBatchId(code)) return 'NOT_A_DYESTUFF_CODE';
  return code === expectedCode.trim() ? 'VERIFIED' : 'MISMATCH';
}
