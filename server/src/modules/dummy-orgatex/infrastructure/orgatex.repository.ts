import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import type { BatchStatus } from '../dto/batch.dto';
import type { LineResult } from '../dto/consumption.dto';
import type { Uom } from '../dto/recipe.dto';
import type { TrainingScenario } from '../../../shared/training-scenario/training-scenario';
import { loadScenario } from './scenario-loader';

export interface BatchRow {
  batchId: string;
  orderNo: string;
  machine: string;
  fabric: string;
  fabricWeightMg: number;
  shade: string;
  status: BatchStatus;
  stationId: string;
  releasedAt: Date | null;
  componentCount: number;
}

export interface RecipeComponentRow {
  seq: number;
  dyestuffCode: string;
  name: string;
  colour: string;
  targetMg: number;
  toleranceMg: number;
  uom: Uom;
  lotNo: string;
}

export interface ConsumptionLineRow {
  seq: number;
  dyestuffCode: string;
  lotNo: string;
  targetMg: number;
  actualMg: number;
  uom: Uom;
  scaleId: string;
  result: LineResult;
}

export interface PostingRow {
  postingId: string;
  batchId: string;
  idempotencyKey: string;
  requestHash: string;
  sessionId: string;
  operator: string;
  completedAt: Date;
  receivedAt: Date;
  lines: ConsumptionLineRow[];
}

export type NewPosting = Omit<PostingRow, 'postingId'>;

/** The (batchId, idempotencyKey) pair already exists: a concurrent request with the same key won. */
export class DuplicateIdempotencyKeyError extends Error {}

/** The batch left RELEASED/WEIGHING before the posting could be stored (e.g. a concurrent post). */
export class BatchNotPostableError extends Error {}

/** Batch states that accept a consumption posting (plan decision 4). */
const POSTABLE: BatchStatus[] = ['RELEASED', 'WEIGHING'];

/**
 * The ONLY code that touches the `orgatex` schema (enforced by test/architecture.spec.ts).
 * It belongs to the training Dummy OrgaTEX, which plays the external MES.
 */
@Injectable()
export class OrgatexRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findBatchesByStation(stationId: string): Promise<BatchRow[]> {
    const rows = await this.prisma.orgatexBatch.findMany({
      where: { stationId },
      orderBy: { queuePosition: 'asc' },
      include: { _count: { select: { components: true } } },
    });
    return rows.map(({ _count, queuePosition: _queuePosition, ...batch }) => ({
      ...batch,
      componentCount: _count.components,
    }));
  }

  async findBatch(batchId: string): Promise<BatchRow | null> {
    const row = await this.prisma.orgatexBatch.findUnique({
      where: { batchId },
      include: { _count: { select: { components: true } } },
    });
    if (!row) return null;
    const { _count, queuePosition: _queuePosition, ...batch } = row;
    return { ...batch, componentCount: _count.components };
  }

  async findRecipe(batchId: string): Promise<RecipeComponentRow[]> {
    const rows = await this.prisma.orgatexRecipeComponent.findMany({
      where: { batchId },
      orderBy: { seq: 'asc' },
    });
    return rows.map(({ batchId: _batchId, ...component }) => component);
  }

  /** Conditional transition: changes the status only if the batch is currently in `from`. */
  async updateStatusIf(batchId: string, from: BatchStatus[], to: BatchStatus): Promise<boolean> {
    const { count } = await this.prisma.orgatexBatch.updateMany({
      where: { batchId, status: { in: from } },
      data: { status: to },
    });
    return count > 0;
  }

  async findPosting(batchId: string, idempotencyKey: string): Promise<PostingRow | null> {
    return this.prisma.orgatexConsumptionPosting.findUnique({
      where: { batchId_idempotencyKey: { batchId, idempotencyKey } },
      include: { lines: { orderBy: { seq: 'asc' }, omit: { postingId: true } } },
    });
  }

  /**
   * Stores the posting with its lines and marks the batch WEIGHED in ONE transaction.
   * @throws DuplicateIdempotencyKeyError if the same key was stored concurrently.
   * @throws BatchNotPostableError if the batch is no longer RELEASED/WEIGHING.
   */
  async createPostingAndMarkWeighed(posting: NewPosting): Promise<PostingRow> {
    const { lines, ...header } = posting;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const marked = await tx.orgatexBatch.updateMany({
          where: { batchId: header.batchId, status: { in: POSTABLE } },
          data: { status: 'WEIGHED' },
        });
        if (marked.count === 0) throw new BatchNotPostableError(header.batchId);
        return tx.orgatexConsumptionPosting.create({
          data: { ...header, lines: { create: lines } },
          include: { lines: { orderBy: { seq: 'asc' }, omit: { postingId: true } } },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DuplicateIdempotencyKeyError(header.idempotencyKey);
      }
      throw error;
    }
  }

  async listPostings(batchId?: string): Promise<PostingRow[]> {
    return this.prisma.orgatexConsumptionPosting.findMany({
      where: batchId ? { batchId } : {},
      orderBy: { receivedAt: 'asc' },
      include: { lines: { orderBy: { seq: 'asc' }, omit: { postingId: true } } },
    });
  }

  /** Training reset: reloads the scenario and deletes every posting. */
  async reloadScenario(scenario: TrainingScenario): Promise<void> {
    await loadScenario(this.prisma, scenario);
  }
}
