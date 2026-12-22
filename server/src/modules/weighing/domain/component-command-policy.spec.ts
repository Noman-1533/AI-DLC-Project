import { checkSequence, identityBlock, scanOutcome } from './component-command-policy';
import { UNVERIFIED, type SessionComponent, type Verification } from './weighing-session';

const component = (seq: number, state: SessionComponent['state']): SessionComponent => ({
  seq,
  dyestuffCode: `DYE-${seq}`,
  name: `Line ${seq}`,
  uom: 'g',
  lotNo: 'L',
  containerId: 'C-12',
  tareMg: 214_000,
  targetMg: 94_000,
  toleranceMg: 500,
  colour: null,
  scaleId: 'scale-3kg',
  state,
  verification: UNVERIFIED,
  actualMg: null,
  confirmedAt: null,
  result: null,
  overshootStartedAt: null,
  overrideRequest: null,
});

const session = (status: 'ACTIVE' | 'COMPLETE' = 'ACTIVE') => ({
  status,
  components: [component(1, 'CONFIRMED'), component(2, 'ACTIVE'), component(3, 'PENDING')],
});

describe('ComponentCommandPolicy: common sequence checks (bolt 010)', () => {
  it('the active seq of an ACTIVE session passes, with its component', () => {
    const check = checkSequence(session(), 2);
    expect(check).toMatchObject({ ok: true, component: { seq: 2, state: 'ACTIVE' } });
  });

  it('a session that is not ACTIVE → SESSION_NOT_ACTIVE, before anything else', () => {
    expect(checkSequence(session('COMPLETE'), 99)).toEqual({
      ok: false,
      code: 'SESSION_NOT_ACTIVE',
      activeSeq: 2,
    });
  });

  it('an unknown seq → COMPONENT_NOT_FOUND', () => {
    expect(checkSequence(session(), 9)).toMatchObject({ ok: false, code: 'COMPONENT_NOT_FOUND' });
  });

  it('a CONFIRMED seq → ALREADY_CONFIRMED (double tap, re-tare after confirm)', () => {
    expect(checkSequence(session(), 1)).toMatchObject({ ok: false, code: 'ALREADY_CONFIRMED' });
  });

  it('a PENDING seq → OUT_OF_SEQUENCE with the active seq (story 007 AC2)', () => {
    expect(checkSequence(session(), 3)).toEqual({
      ok: false,
      code: 'OUT_OF_SEQUENCE',
      activeSeq: 2,
    });
  });

  it('all confirmed: no active seq', () => {
    const done = { status: 'ACTIVE' as const, components: [component(1, 'CONFIRMED')] };
    expect(checkSequence(done, 1)).toEqual({
      ok: false,
      code: 'ALREADY_CONFIRMED',
      activeSeq: null,
    });
  });
});

describe('IdentityPolicy (D-09, model decision 2)', () => {
  const v = (state: Verification['state']): Verification => ({
    state,
    scannedCode: state === 'UNVERIFIED' ? null : 'X',
    at: null,
  });

  it.each([
    // [state, requireDyestuffScan, expected]
    ['UNVERIFIED', false, null],
    ['VERIFIED', false, null],
    ['MISMATCH', false, 'IDENTITY_MISMATCH'],
    ['UNVERIFIED', true, 'IDENTITY_NOT_VERIFIED'],
    ['VERIFIED', true, null],
    ['MISMATCH', true, 'IDENTITY_MISMATCH'],
  ] as const)('%s with requireDyestuffScan=%s → %s', (state, required, expected) => {
    expect(identityBlock(v(state), required)).toBe(expected);
  });
});

describe('Scan outcome (story 005)', () => {
  const batchIds = new Set(['B-24187', 'B-24188']);
  const isBatchId = (c: string) => batchIds.has(c);

  it('the expected code → VERIFIED', () => {
    expect(scanOutcome('DYE-4471', 'DYE-4471', isBatchId)).toBe('VERIFIED');
  });

  it('another code → MISMATCH (story 005 AC2)', () => {
    expect(scanOutcome('DYE-4471', 'DYE-1180', isBatchId)).toBe('MISMATCH');
  });

  it('surrounding spaces are trimmed; the comparison is otherwise exact', () => {
    expect(scanOutcome('DYE-4471', '  DYE-4471 ', isBatchId)).toBe('VERIFIED');
    expect(scanOutcome('DYE-4471', 'dye-4471', isBatchId)).toBe('MISMATCH');
  });

  it('a known batch id → NOT_A_DYESTUFF_CODE (edge case)', () => {
    expect(scanOutcome('DYE-4471', 'B-24188', isBatchId)).toBe('NOT_A_DYESTUFF_CODE');
    expect(scanOutcome('DYE-4471', ' B-24187 ', isBatchId)).toBe('NOT_A_DYESTUFF_CODE');
  });
});
