import { DomainError } from '../../../shared/errors/domain-error';
import { describeScale, ScaleInfo, selectScale } from './scale-selection';

const SCALES: ScaleInfo[] = [
  { scaleId: 'scale-3kg', class: 'precision', capacityMg: 3_000_000 },
  { scaleId: 'scale-32kg', class: 'floor', capacityMg: 32_000_000 },
];
const THRESHOLD = 2_000_000;

describe('scale selection (story 002, D-01, WB-21)', () => {
  it.each([
    ['Blue RSPL', 1_240_000],
    ['Red RB', 386_000],
    ['Yellow RGB', 94_000],
  ])('%s (≤ 2 000 g) → scale-3kg, "3 kg precision", unit g', (_name, targetMg) => {
    expect(selectScale(1, targetMg, THRESHOLD, SCALES)).toEqual({
      scaleId: 'scale-3kg',
      label: '3 kg precision',
      uom: 'g',
      capacityMg: 3_000_000,
    });
  });

  it.each([
    ['Sodium Sulphate', 24_000_000],
    ['Soda Ash', 9_600_000],
  ])('%s (> 2 000 g) → scale-32kg, "32 kg floor", unit kg', (_name, targetMg) => {
    expect(selectScale(4, targetMg, THRESHOLD, SCALES)).toMatchObject({
      scaleId: 'scale-32kg',
      label: '32 kg floor',
      uom: 'kg',
    });
  });

  it('boundary: exactly 2 000 000 mg → 3 kg; 2 000 100 mg → 32 kg', () => {
    expect(selectScale(1, 2_000_000, THRESHOLD, SCALES).scaleId).toBe('scale-3kg');
    expect(selectScale(1, 2_000_100, THRESHOLD, SCALES).scaleId).toBe('scale-32kg');
  });

  it('follows a changed threshold without a code change (NFR-15)', () => {
    expect(selectScale(1, 1_240_000, 1_000_000, SCALES).scaleId).toBe('scale-32kg');
    expect(selectScale(1, 2_500_000, 2_500_000, SCALES).scaleId).toBe('scale-3kg');
  });

  it('a target above the chosen scale’s capacity → NO_SUITABLE_SCALE (defensive)', () => {
    let error: unknown;
    try {
      selectScale(2, 2_800_000, 3_000_000, [{ ...SCALES[0], capacityMg: 2_500_000 }, SCALES[1]]);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({
      code: 'NO_SUITABLE_SCALE',
      details: { seq: 2, targetMg: 2_800_000, scaleId: 'scale-3kg', capacityMg: 2_500_000 },
    });
  });

  it('a scale the station does not have → NO_SUITABLE_SCALE; no fallback to the other one', () => {
    expect(() => selectScale(1, 94_000, THRESHOLD, [SCALES[1]])).toThrow(
      expect.objectContaining({
        code: 'NO_SUITABLE_SCALE',
        details: expect.objectContaining({ capacityMg: null }) as unknown,
      }) as Error,
    );
  });

  it('describes any scale by capacity and class', () => {
    expect(describeScale({ scaleId: 'x', class: 'floor', capacityMg: 1_500_000 }).label).toBe(
      '1.5 kg floor',
    );
  });
});
