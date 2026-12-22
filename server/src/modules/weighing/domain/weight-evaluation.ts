/**
 * Story 003: a live reading turned into zone, still-to-weigh, bar position and the confirm verdict.
 * Pure and integer-only (NFR-6): every quantity is whole milligrams, no floating point.
 */
import type { IdentityBlock } from './component-command-policy';
import { overrideAvailable, recoveryActions, type RecoveryAction } from './override-policy';
import { surplusMg, surplusPctTenths } from './surplus-policy';

export type WeightZone = 'UNDER' | 'NEAR' | 'OK' | 'OVER';

/**
 * Why the current reading cannot be confirmed; null when it can. The first that applies wins:
 * SCALE_OFFLINE → CONTAINER_MISSING → IDENTITY_* (bolt 010) → OUT_OF_RANGE → OVER/UNDER_TOLERANCE.
 */
export type BlockedBy =
  | 'SCALE_OFFLINE'
  | 'CONTAINER_MISSING'
  | IdentityBlock
  | 'OUT_OF_RANGE'
  | 'UNDER_TOLERANCE'
  | 'OVER_TOLERANCE';

/** The inclusive band [target − tol, target + tol] (D-02). */
export interface ToleranceBand {
  targetMg: number;
  toleranceMg: number;
  minMg: number;
  maxMg: number;
}

export interface EvaluationInput {
  targetMg: number;
  toleranceMg: number;
  /** Capacity of the selected scale (U-09: a reading above it is not confirmable). */
  capacityMg: number;
  /** No container is assigned to the line (unit 003 story 003 edge case): confirm is blocked. */
  containerMissing?: boolean;
  /** The identity policy's verdict on the active component (bolt 010 model decision 2). */
  identity?: IdentityBlock | null;
  /** The latest reading, or null while the scale is unavailable. */
  reading: { weightMg: number; isOverCapacity?: boolean } | null;
}

export interface Evaluation {
  zone: WeightZone | null;
  remainingMg: number;
  barMaxMg: number;
  /** Bar fill, capped to [0, barMaxMg]. */
  fillMg: number;
  targetMg: number;
  minMg: number;
  maxMg: number;
  /** weighed − target while OVER (FR-14; U-08 decided in WB-24, ADR-005); 0 otherwise. */
  surplusMg: number;
  /** The surplus in tenths of a percent of the target (2.6 % → 26); 0 unless OVER. */
  surplusPctTenths: number;
  canConfirm: boolean;
  blockedBy: BlockedBy | null;
  /** What the operator can do while OVER (story 008 AC4); empty otherwise. */
  recoveryActions: RecoveryAction[];
  /** A supervisor override could confirm this reading (D-08, both sides of the band). */
  overrideAvailable: boolean;
}

export function toleranceBand(targetMg: number, toleranceMg: number): ToleranceBand {
  assertNonNegativeInt(targetMg, 'targetMg');
  assertNonNegativeInt(toleranceMg, 'toleranceMg');
  return { targetMg, toleranceMg, minMg: targetMg - toleranceMg, maxMg: targetMg + toleranceMg };
}

/**
 * D-05 order: above the band → OVER; in the band → OK; at least 90% of target → NEAR; else UNDER.
 * "90%" is compared as weight × 10 ≥ target × 9 so no fraction is ever formed.
 */
export function zoneOf(weightMg: number, band: ToleranceBand): WeightZone {
  if (weightMg > band.maxMg) return 'OVER';
  if (weightMg >= band.minMg) return 'OK';
  if (weightMg * 10 >= band.targetMg * 9) return 'NEAR';
  return 'UNDER';
}

/** D-05: bar max = target × 4/3, to the nearest mg (thirds never tie, so no tie rule is needed). */
export function barMaxMg(targetMg: number): number {
  return Math.floor((targetMg * 8 + 3) / 6);
}

export function evaluate(input: EvaluationInput): Evaluation {
  const band = toleranceBand(input.targetMg, input.toleranceMg);
  const barMax = barMaxMg(band.targetMg);
  const base = { barMaxMg: barMax, targetMg: band.targetMg, minMg: band.minMg, maxMg: band.maxMg };

  if (input.reading === null) {
    return {
      ...base,
      zone: null,
      remainingMg: band.targetMg,
      fillMg: 0,
      surplusMg: 0,
      surplusPctTenths: 0,
      canConfirm: false,
      blockedBy: 'SCALE_OFFLINE',
      recoveryActions: [],
      overrideAvailable: false,
    };
  }

  const weight = input.reading.weightMg;
  const zone = zoneOf(weight, band);
  const outOfRange =
    weight < 0 || weight > input.capacityMg || input.reading.isOverCapacity === true;
  const blockedBy: BlockedBy | null = input.containerMissing
    ? 'CONTAINER_MISSING'
    : input.identity
      ? input.identity
      : outOfRange
        ? 'OUT_OF_RANGE'
        : zone === 'OVER'
          ? 'OVER_TOLERANCE'
          : zone === 'OK'
            ? null
            : 'UNDER_TOLERANCE';

  const surplus = surplusMg(weight, band);
  const verdict = { zone, blockedBy };
  return {
    ...base,
    zone,
    remainingMg: Math.max(band.targetMg - weight, 0),
    fillMg: Math.min(Math.max(weight, 0), barMax),
    surplusMg: surplus,
    surplusPctTenths: surplusPctTenths(surplus, band.targetMg),
    canConfirm: blockedBy === null,
    blockedBy,
    recoveryActions: recoveryActions(verdict),
    overrideAvailable: overrideAvailable(verdict),
  };
}

function assertNonNegativeInt(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer (milligrams)`);
  }
}
