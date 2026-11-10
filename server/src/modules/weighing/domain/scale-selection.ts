import { DomainError } from '../../../shared/errors/domain-error';

/** The station's two scales (D-01 names exactly these). Labels and capacities come from the gateway. */
export const PRECISION_SCALE_ID = 'scale-3kg';
export const FLOOR_SCALE_ID = 'scale-32kg';

export interface ScaleInfo {
  scaleId: string;
  class: 'precision' | 'floor';
  capacityMg: number;
}

/** Which scale a component is weighed on, as the station shows it (story 002). */
export interface ScaleSelection {
  scaleId: string;
  /** "3 kg precision" / "32 kg floor" */
  label: string;
  /** Display unit of the readouts: g on the precision scale, kg on the floor scale. */
  uom: 'g' | 'kg';
  capacityMg: number;
}

/**
 * D-01 / story 002: target ≤ threshold → precision scale, otherwise the floor scale. The threshold
 * is station configuration (NFR-15). A target above the chosen scale's capacity, or a scale the
 * station does not have, is NO_SUITABLE_SCALE (defensive; not in the seed). There is no fallback
 * to the other scale.
 */
export function selectScale(
  seq: number,
  targetMg: number,
  thresholdMg: number,
  scales: readonly ScaleInfo[],
): ScaleSelection {
  const scaleId = targetMg <= thresholdMg ? PRECISION_SCALE_ID : FLOOR_SCALE_ID;
  const scale = scales.find((s) => s.scaleId === scaleId);
  if (!scale || scale.capacityMg < targetMg) {
    throw new DomainError('NO_SUITABLE_SCALE', 'No scale can weigh this component', {
      seq,
      targetMg,
      scaleId,
      capacityMg: scale?.capacityMg ?? null,
    });
  }
  return describeScale(scale);
}

/** The station's description of a scale: label and display unit. */
export function describeScale(scale: ScaleInfo): ScaleSelection {
  return {
    scaleId: scale.scaleId,
    label: `${scale.capacityMg / 1_000_000} kg ${scale.class}`,
    uom: scale.class === 'precision' ? 'g' : 'kg',
    capacityMg: scale.capacityMg,
  };
}
