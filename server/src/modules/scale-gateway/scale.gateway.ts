/**
 * WeighingMS's port to the scale indicators (IR-07 / NFR-14, A-05).
 * WeighingMS code depends only on this interface and the SCALE_GATEWAY token.
 * Swapping the training dummy for real indicators changes only the provider binding.
 */

export interface Scale {
  scaleId: string;
  class: 'precision' | 'floor';
  capacityMg: number;
  resolutionMg: number;
}

export interface ScaleStatus {
  scaleId: string;
  online: boolean;
  isStable: boolean;
}

/** One sample. `weightMg` is net, integer mg, and may be negative (U-09). */
export interface WeightReading {
  scaleId: string;
  weightMg: number;
  isStable: boolean;
  isOverCapacity: boolean;
  /** ISO 8601 UTC */
  timestamp: string;
}

export interface ScaleGateway {
  /** Throws DomainError SCALE_UNAVAILABLE. */
  listScales(): Promise<Scale[]>;
  /** Throws DomainError SCALE_NOT_FOUND or SCALE_UNAVAILABLE. */
  getStatus(scaleId: string): Promise<ScaleStatus>;
  /** Throws DomainError SCALE_NOT_FOUND or SCALE_UNAVAILABLE. */
  readWeight(scaleId: string): Promise<WeightReading>;
  /** Zero the scale; returns the reading after tare. Throws SCALE_NOT_FOUND or SCALE_UNAVAILABLE. */
  tare(scaleId: string): Promise<WeightReading>;
}

export const SCALE_GATEWAY = Symbol('SCALE_GATEWAY');
