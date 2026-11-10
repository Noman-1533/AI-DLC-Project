/**
 * Station rules for OrgaTEX batch statuses (D-04, FR-1, FR-2). Pure functions: no NestJS,
 * Prisma or HTTP.
 */
export type BatchStatus = 'QUEUED' | 'RELEASED' | 'WEIGHING' | 'WEIGHED' | 'CANCELLED';

export interface StationFlags {
  /** RELEASED: the operator may start it. */
  isSelectable: boolean;
  /** WEIGHING: the operator may resume it. */
  isResumable: boolean;
}

/** RELEASED → selectable; WEIGHING → resumable; QUEUED, WEIGHED, CANCELLED → neither. */
export function stationFlags(status: BatchStatus): StationFlags {
  return { isSelectable: status === 'RELEASED', isResumable: status === 'WEIGHING' };
}

/**
 * What selecting a batch does (story 002):
 * - `start`: RELEASED → set WEIGHING;
 * - `resume`: already WEIGHING → no status change (also makes a quick second selection harmless);
 * - `refuse`: anything else → BATCH_NOT_RELEASED.
 */
export type SelectionDecision = 'start' | 'resume' | 'refuse';

export function decideSelection(status: BatchStatus): SelectionDecision {
  switch (status) {
    case 'RELEASED':
      return 'start';
    case 'WEIGHING':
      return 'resume';
    case 'QUEUED':
    case 'WEIGHED':
    case 'CANCELLED':
      return 'refuse';
  }
}
