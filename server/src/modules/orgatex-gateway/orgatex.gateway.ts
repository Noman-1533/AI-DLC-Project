/**
 * WeighingMS's port to OrgaTEX (boundary B2, IR-07 / NFR-14).
 * WeighingMS code depends only on this interface and the ORGATEX_GATEWAY token.
 * Swapping the training dummy for a real OrgaTEX adapter changes only the provider binding.
 */

export type OrgatexBatchStatus = 'QUEUED' | 'RELEASED' | 'WEIGHING' | 'WEIGHED' | 'CANCELLED';

export interface OrgatexBatch {
  batchId: string;
  orderNo: string;
  machine: string;
  fabric: string;
  fabricWeightMg: number;
  shade: string;
  componentCount: number;
  status: OrgatexBatchStatus;
  stationId: string;
  releasedAt: string | null;
}

export interface OrgatexRecipeComponent {
  seq: number;
  dyestuffCode: string;
  name: string;
  colour: string;
  targetMg: number;
  toleranceMg: number;
  uom: 'g' | 'kg';
  lotNo: string;
}

export interface OrgatexRecipe {
  batchId: string;
  shade: string;
  items: OrgatexRecipeComponent[];
}

/** One consumed component in the write-back (FR-17). Quantities are integer milligrams. */
export interface OrgatexConsumptionLine {
  seq: number;
  dyestuffCode: string;
  lotNo: string;
  targetMg: number;
  actualMg: number;
  uom: 'g' | 'kg';
  scaleId: string;
  result: 'IN_TOLERANCE' | 'OVERRIDDEN';
}

export interface OrgatexConsumption {
  sessionId: string;
  operator: string;
  /** ISO 8601 UTC */
  completedAt: string;
  lines: OrgatexConsumptionLine[];
}

/** OrgaTEX's acknowledgement; identical on every replay of the same Idempotency-Key. */
export interface OrgatexConsumptionReceipt {
  postingId: string;
  batchId: string;
  /** ISO 8601 UTC - shown as "CONFIRMED hh:mm:ss" (FR-17 AC4). */
  receivedAt: string;
}

export interface OrgatexGateway {
  /** Batch queue for a station. Throws DomainError ORGATEX_UNAVAILABLE. */
  listBatches(stationId: string): Promise<OrgatexBatch[]>;
  /** Throws DomainError BATCH_NOT_FOUND or ORGATEX_UNAVAILABLE. */
  getBatch(batchId: string): Promise<OrgatexBatch>;
  /** Throws DomainError BATCH_NOT_FOUND or ORGATEX_UNAVAILABLE. */
  getRecipe(batchId: string): Promise<OrgatexRecipe>;
  /**
   * Batch → WEIGHING on selection (U-06); a no-op if it is already WEIGHING.
   * Throws DomainError BATCH_NOT_FOUND, BATCH_NOT_RELEASED, BATCH_ALREADY_WEIGHED or
   * ORGATEX_UNAVAILABLE.
   */
  setBatchWeighing(batchId: string): Promise<OrgatexBatch>;
  /**
   * Idempotent consumption write-back: retrying with the same key never double-posts (NFR-5).
   * Throws DomainError BATCH_NOT_FOUND, BATCH_NOT_RELEASED, BATCH_ALREADY_WEIGHED,
   * IDEMPOTENCY_CONFLICT, VALIDATION_FAILED or ORGATEX_UNAVAILABLE.
   */
  postConsumption(
    batchId: string,
    idempotencyKey: string,
    consumption: OrgatexConsumption,
  ): Promise<OrgatexConsumptionReceipt>;
}

export const ORGATEX_GATEWAY = Symbol('ORGATEX_GATEWAY');
