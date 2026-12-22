/**
 * SurplusPolicy (story 008, ADR-005). The ONE place where U-08 lives: surplus is measured above
 * the TARGET (weighed − target), as FR-14 and the prototype say. Integer mg only (NFR-6).
 */

/** Weighed − target while the weight is above the upper limit; 0 otherwise. */
export function surplusMg(weightMg: number, band: { targetMg: number; maxMg: number }): number {
  return weightMg > band.maxMg ? weightMg - band.targetMg : 0;
}

/**
 * The surplus as tenths of a percent of the target, rounded half up, without fractions:
 * 2 400 mg on 94 000 mg → 26 ("+2.6 %"). 0 when there is no surplus or no target.
 */
export function surplusPctTenths(surplus: number, targetMg: number): number {
  if (surplus <= 0 || targetMg <= 0) return 0;
  return Math.floor((surplus * 1000 + Math.floor(targetMg / 2)) / targetMg);
}
