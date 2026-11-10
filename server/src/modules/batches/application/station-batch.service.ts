import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import {
  ORGATEX_GATEWAY,
  type OrgatexBatch,
  type OrgatexGateway,
} from '../../orgatex-gateway/orgatex.gateway';
import { decideSelection, stationFlags } from '../domain/station-batch';
import { mergeRecipe, type StationRecipeLine } from '../domain/station-recipe';
import { ContainerRecord, ContainerRepository } from '../infrastructure/container.repository';

export interface StationBatch {
  batchId: string;
  orderNo: string;
  machine: string;
  fabric: string;
  shade: string;
  componentCount: number;
  status: OrgatexBatch['status'];
  isSelectable: boolean;
  isResumable: boolean;
}

export interface StationQueue {
  stationId: string;
  /** When OrgaTEX answered ("Queue received from OrgaTEX at hh:mm"). */
  receivedAt: string;
  items: StationBatch[];
}

export interface StationRecipe {
  batchId: string;
  shade: string;
  componentCount: number;
  items: StationRecipeLine[];
}

export interface SelectionResult {
  batch: StationBatch;
  /** True when the batch was already WEIGHING: nothing was changed. */
  isResume: boolean;
  recipe: StationRecipe;
}

/**
 * The station's view of OrgaTEX's work (unit 003). Every call reads OrgaTEX through
 * ORGATEX_GATEWAY: nothing is cached, so a status is never stale (story 001 technical note).
 * Gateway errors (BATCH_NOT_FOUND, ORGATEX_UNAVAILABLE) pass through unchanged.
 */
@Injectable()
export class StationBatchService {
  constructor(
    @Inject(ORGATEX_GATEWAY) private readonly orgatex: OrgatexGateway,
    private readonly containers: ContainerRepository,
    private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async getQueue(): Promise<StationQueue> {
    const stationId = this.config.stationId;
    const batches = await this.orgatex.listBatches(stationId);
    return {
      stationId,
      receivedAt: new Date(this.clock.now()).toISOString(),
      items: batches.map(toStationBatch),
    };
  }

  /**
   * Story 002: refuse anything but RELEASED or WEIGHING; read the recipe BEFORE changing the
   * status (plan decision 2), so a batch is never left WEIGHING without a loadable recipe.
   */
  async select(batchId: string): Promise<SelectionResult> {
    const batch = await this.orgatex.getBatch(batchId);
    const decision = decideSelection(batch.status);
    if (decision === 'refuse') throw notReleased(batch.batchId, batch.status);

    const recipe = await this.getRecipe(batch.batchId);
    if (decision === 'resume') return { batch: toStationBatch(batch), isResume: true, recipe };

    const weighing = await this.setWeighing(batch.batchId);
    return { batch: toStationBatch(weighing), isResume: false, recipe };
  }

  async getRecipe(batchId: string): Promise<StationRecipe> {
    const recipe = await this.orgatex.getRecipe(batchId);
    const assignments = await this.containers.findAssignments(recipe.batchId);
    const items = mergeRecipe(recipe.items, assignments);
    return { batchId: recipe.batchId, shade: recipe.shade, componentCount: items.length, items };
  }

  listContainers(): Promise<ContainerRecord[]> {
    return this.containers.listContainers();
  }

  /** Another station may have moved the batch since it was read: report it the same way. */
  private async setWeighing(batchId: string): Promise<OrgatexBatch> {
    try {
      return await this.orgatex.setBatchWeighing(batchId);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'BATCH_ALREADY_WEIGHED') {
        throw notReleased(batchId, 'WEIGHED');
      }
      throw error;
    }
  }
}

function toStationBatch(batch: OrgatexBatch): StationBatch {
  return {
    batchId: batch.batchId,
    orderNo: batch.orderNo,
    machine: batch.machine,
    fabric: batch.fabric,
    shade: batch.shade,
    componentCount: batch.componentCount,
    status: batch.status,
    ...stationFlags(batch.status),
  };
}

/** Plan decision 6: the error carries the current status so the UI can explain the refusal. */
function notReleased(batchId: string, status: OrgatexBatch['status']): DomainError {
  return new DomainError('BATCH_NOT_RELEASED', 'Batch not released', { batchId, status });
}
