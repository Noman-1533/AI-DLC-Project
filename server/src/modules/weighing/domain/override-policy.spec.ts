import { overrideAvailable, overrideDecision, recoveryActions } from './override-policy';
import { surplusMg, surplusPctTenths } from './surplus-policy';
import { evaluate } from './weight-evaluation';

const YELLOW = { targetMg: 94_000, toleranceMg: 500, capacityMg: 3_000_000 };
const at = (weightMg: number, extra: Partial<Parameters<typeof evaluate>[0]> = {}) =>
  evaluate({ ...YELLOW, ...extra, reading: { weightMg } });

describe('SurplusPolicy (story 008, ADR-005: U-08 = above target)', () => {
  const band = { targetMg: 94_000, maxMg: 94_500 };

  it('Yellow RGB at 96.4 g → surplus 2 400 mg, +2.6 % (FR-14 AC1)', () => {
    expect(surplusMg(96_400, band)).toBe(2_400);
    expect(surplusPctTenths(2_400, 94_000)).toBe(26);
  });

  it('94.5 g (upper limit, inclusive) → no surplus; 94.6 g → 600 mg, +0.6 %', () => {
    expect(surplusMg(94_500, band)).toBe(0);
    expect(surplusMg(94_600, band)).toBe(600);
    expect(surplusPctTenths(600, 94_000)).toBe(6);
  });

  it('rounds the percentage half up, in integers only', () => {
    expect(surplusPctTenths(50, 1_000)).toBe(50); // 5.0 %
    expect(surplusPctTenths(1_005, 20_000)).toBe(50); // 5.025 % → 5.0
    expect(surplusPctTenths(1_010, 20_000)).toBe(51); // 5.05 % → 5.1 (half up)
    expect(surplusPctTenths(1_009, 20_000)).toBe(50); // 5.045 % → 5.0
  });

  it('no surplus or no target → 0 %', () => {
    expect(surplusPctTenths(0, 94_000)).toBe(0);
    expect(surplusPctTenths(-5, 94_000)).toBe(0);
    expect(surplusPctTenths(2_400, 0)).toBe(0);
  });
});

describe('evaluation while over (story 008 AC1, AC3, AC4)', () => {
  it('96.4 g: zone OVER, surplus 2 400 mg / 26 tenths, the four recovery actions, override available', () => {
    expect(at(96_400)).toMatchObject({
      zone: 'OVER',
      surplusMg: 2_400,
      surplusPctTenths: 26,
      canConfirm: false,
      blockedBy: 'OVER_TOLERANCE',
      recoveryActions: ['REMOVE_MATERIAL', 'RETARE', 'QUIT', 'SUPERVISOR_OVERRIDE'],
      overrideAvailable: true,
    });
  });

  it('removed back into the band (94.2 g): OK, confirmable, no recovery actions, no override', () => {
    expect(at(94_200)).toMatchObject({
      zone: 'OK',
      surplusMg: 0,
      surplusPctTenths: 0,
      canConfirm: true,
      recoveryActions: [],
      overrideAvailable: false,
    });
  });

  it('a wrong dyestuff while over: the actions are listed without the override (D-09)', () => {
    expect(at(96_400, { identity: 'IDENTITY_MISMATCH' })).toMatchObject({
      recoveryActions: ['REMOVE_MATERIAL', 'RETARE', 'QUIT'],
      overrideAvailable: false,
    });
  });
});

describe('override applicability (story 009, D-08 / U-02: both sides of the band)', () => {
  it.each([
    ['93.4 g (below the band)', true, 93_400, {}],
    ['60.0 g (below the band)', true, 60_000, {}],
    ['94.6 g (over)', true, 94_600, {}],
    ['94.0 g (in the band)', false, 94_000, {}],
    ['94.5 g (upper limit)', false, 94_500, {}],
    ['3 100 g (over capacity)', false, 3_100_000, {}],
    ['96.4 g with no container', false, 96_400, { containerMissing: true }],
    [
      '96.4 g with a required scan missing',
      false,
      96_400,
      { identity: 'IDENTITY_NOT_VERIFIED' as const },
    ],
  ])('%s → override available: %s', (_label, expected, mg, extra) => {
    expect(overrideAvailable(at(mg, extra))).toBe(expected);
  });

  it('scale offline → not available', () => {
    expect(evaluate({ ...YELLOW, reading: null }).overrideAvailable).toBe(false);
  });

  it('decision at override time: applicable, out of range (422) or not applicable (409)', () => {
    expect(overrideDecision(at(96_400))).toBe('APPLICABLE');
    expect(overrideDecision(at(93_400))).toBe('APPLICABLE');
    expect(overrideDecision(at(94_000))).toBe('NOT_APPLICABLE');
    expect(overrideDecision(at(3_100_000))).toBe('OUT_OF_RANGE');
    expect(overrideDecision(evaluate({ ...YELLOW, reading: null }))).toBe('NOT_APPLICABLE');
  });

  it('recovery actions only while OVER', () => {
    expect(recoveryActions(at(93_400))).toEqual([]);
    expect(recoveryActions({ zone: null, blockedBy: 'SCALE_OFFLINE' })).toEqual([]);
  });
});
