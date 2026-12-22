import { barMaxMg, evaluate, toleranceBand, zoneOf } from './weight-evaluation';

const YELLOW = { targetMg: 94_000, toleranceMg: 500, capacityMg: 3_000_000 };
const SULPHATE = { targetMg: 24_000_000, toleranceMg: 120_000, capacityMg: 32_000_000 };
const at = (weightMg: number, line = YELLOW) => evaluate({ ...line, reading: { weightMg } });

describe('weight evaluation (story 003, WB-22) - integer mg only', () => {
  describe('Workbook Step 22 mandatory boundaries: Yellow RGB 94.0 g ± 0.5 g', () => {
    // 93.4 g is below the band ("under tolerance", Workbook) and ≥ 90% of target, so its zone is
    // NEAR by D-05; either way it cannot be confirmed.
    it.each([
      [93_400, 'NEAR', false, 'UNDER_TOLERANCE'],
      [93_500, 'OK', true, null],
      [94_000, 'OK', true, null],
      [94_500, 'OK', true, null],
      [94_600, 'OVER', false, 'OVER_TOLERANCE'],
    ])('%i mg → %s, canConfirm %s', (weightMg, zone, canConfirm, blockedBy) => {
      expect(at(weightMg)).toMatchObject({ zone, canConfirm, blockedBy });
    });

    it('the band is 93 500 – 94 500 mg, inclusive at both limits (D-02)', () => {
      expect(at(94_000)).toMatchObject({ minMg: 93_500, maxMg: 94_500, targetMg: 94_000 });
    });
  });

  describe('Sodium Sulphate 24.000 kg ± 0.120 kg', () => {
    it.each([
      [23_880_000, true],
      [24_120_000, true],
      [23_879_000, false],
      [24_121_000, false],
    ])('%i mg → canConfirm %s', (weightMg, canConfirm) => {
      expect(at(weightMg, SULPHATE).canConfirm).toBe(canConfirm);
    });
  });

  describe('zones (D-05)', () => {
    const band = toleranceBand(94_000, 500);
    it('below 90% of target is UNDER; from 90% to below the lower limit is NEAR', () => {
      expect(zoneOf(84_599, band)).toBe('UNDER');
      expect(zoneOf(84_600, band)).toBe('NEAR'); // exactly 90% of 94 000
      expect(zoneOf(93_499, band)).toBe('NEAR');
      expect(zoneOf(93_500, band)).toBe('OK');
    });

    it('tolerance 0: only exactly the target is OK (edge case)', () => {
      const exact = toleranceBand(1_000, 0);
      expect([999, 1_000, 1_001].map((w) => zoneOf(w, exact))).toEqual(['NEAR', 'OK', 'OVER']);
    });

    it('rounding edge: 94.55 g is judged in mg - 94 550 is OVER (display rounding is the UI’s)', () => {
      expect(at(94_550)).toMatchObject({ zone: 'OVER', canConfirm: false });
    });
  });

  describe('still to weigh, bar and surplus', () => {
    it('Yellow RGB at 60.0 g: 34.0 g remaining; at or above target: 0, never negative', () => {
      expect(at(60_000).remainingMg).toBe(34_000);
      expect(at(94_000).remainingMg).toBe(0);
      expect(at(96_400).remainingMg).toBe(0);
    });

    it('bar max = target × 4/3 to the nearest mg: 125 333 mg ("125.3 g"), target at 75%', () => {
      expect(at(0).barMaxMg).toBe(125_333);
      expect(barMaxMg(3)).toBe(4);
      expect(barMaxMg(2)).toBe(3); // 2.67 rounds up
      expect(barMaxMg(1)).toBe(1); // 1.33 rounds down
      expect(barMaxMg(24_000_000)).toBe(32_000_000);
    });

    it('the fill is capped to [0, bar max]', () => {
      expect(at(60_000).fillMg).toBe(60_000);
      expect(at(200_000).fillMg).toBe(125_333);
      expect(at(-500).fillMg).toBe(0);
    });

    it('surplus = weighed − target while OVER (96.4 g → +2.4 g); 0 otherwise', () => {
      expect(at(96_400).surplusMg).toBe(2_400);
      expect(at(94_500).surplusMg).toBe(0);
      expect(at(50_000).surplusMg).toBe(0);
    });
  });

  describe('readings that can never be confirmed (U-09 interim, D-13)', () => {
    it('a negative reading is shown but blocked as OUT_OF_RANGE', () => {
      expect(at(-2_000)).toMatchObject({
        zone: 'UNDER',
        canConfirm: false,
        blockedBy: 'OUT_OF_RANGE',
      });
    });

    it('a reading above the scale capacity, or flagged over capacity, is OUT_OF_RANGE', () => {
      const line = { targetMg: 2_999_000, toleranceMg: 5_000, capacityMg: 3_000_000 };
      expect(at(3_000_100, line)).toMatchObject({ canConfirm: false, blockedBy: 'OUT_OF_RANGE' });
      expect(
        evaluate({ ...line, reading: { weightMg: 3_000_000, isOverCapacity: true } }),
      ).toMatchObject({ zone: 'OK', canConfirm: false, blockedBy: 'OUT_OF_RANGE' });
      expect(at(3_000_000, line)).toMatchObject({ canConfirm: true });
    });

    it('a line with no container is shown but blocked as CONTAINER_MISSING (unit 003 edge case)', () => {
      expect(
        evaluate({ ...YELLOW, containerMissing: true, reading: { weightMg: 94_000 } }),
      ).toMatchObject({ zone: 'OK', canConfirm: false, blockedBy: 'CONTAINER_MISSING' });
    });

    it('identity (bolt 010): a mismatch or a missing required scan blocks an in-band reading', () => {
      const ok = { weightMg: 94_000 };
      expect(evaluate({ ...YELLOW, identity: 'IDENTITY_MISMATCH', reading: ok })).toMatchObject({
        zone: 'OK',
        canConfirm: false,
        blockedBy: 'IDENTITY_MISMATCH',
      });
      expect(evaluate({ ...YELLOW, identity: 'IDENTITY_NOT_VERIFIED', reading: ok })).toMatchObject(
        { canConfirm: false, blockedBy: 'IDENTITY_NOT_VERIFIED' },
      );
      expect(evaluate({ ...YELLOW, identity: null, reading: ok })).toMatchObject({
        canConfirm: true,
        blockedBy: null,
      });
    });

    it('blockedBy order: SCALE_OFFLINE → CONTAINER_MISSING → IDENTITY → OUT_OF_RANGE → tolerance', () => {
      const identity = 'IDENTITY_MISMATCH' as const;
      const over = { weightMg: 3_000_100 }; // out of range AND over tolerance
      expect(
        evaluate({ ...YELLOW, containerMissing: true, identity, reading: null }).blockedBy,
      ).toBe('SCALE_OFFLINE');
      expect(
        evaluate({ ...YELLOW, containerMissing: true, identity, reading: over }).blockedBy,
      ).toBe('CONTAINER_MISSING');
      expect(evaluate({ ...YELLOW, identity, reading: over }).blockedBy).toBe('IDENTITY_MISMATCH');
      expect(evaluate({ ...YELLOW, reading: over }).blockedBy).toBe('OUT_OF_RANGE');
      expect(evaluate({ ...YELLOW, reading: { weightMg: 94_600 } }).blockedBy).toBe(
        'OVER_TOLERANCE',
      );
    });

    it('no reading (scale offline): no zone, nothing weighed, SCALE_OFFLINE', () => {
      expect(evaluate({ ...YELLOW, reading: null })).toEqual({
        zone: null,
        remainingMg: 94_000,
        barMaxMg: 125_333,
        fillMg: 0,
        targetMg: 94_000,
        minMg: 93_500,
        maxMg: 94_500,
        surplusMg: 0,
        canConfirm: false,
        blockedBy: 'SCALE_OFFLINE',
        surplusPctTenths: 0,
        recoveryActions: [],
        overrideAvailable: false,
      });
    });
  });

  it('refuses a fractional or negative target or tolerance (NFR-6)', () => {
    expect(() => toleranceBand(94_000.5, 500)).toThrow('targetMg must be a non-negative integer');
    expect(() => toleranceBand(94_000, -1)).toThrow('toleranceMg must be a non-negative integer');
  });
});
