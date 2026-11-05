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

export interface OrgatexGateway {
  /** Batch queue for a station. Throws DomainError ORGATEX_UNAVAILABLE. */
  listBatches(stationId: string): Promise<OrgatexBatch[]>;
  /** Throws DomainError BATCH_NOT_FOUND or ORGATEX_UNAVAILABLE. */
  getBatch(batchId: string): Promise<OrgatexBatch>;
  /** Throws DomainError BATCH_NOT_FOUND or ORGATEX_UNAVAILABLE. */
  getRecipe(batchId: string): Promise<OrgatexRecipe>;
}

export const ORGATEX_GATEWAY = Symbol('ORGATEX_GATEWAY');
