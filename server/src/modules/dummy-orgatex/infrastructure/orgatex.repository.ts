import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import type { BatchStatus } from '../dto/batch.dto';
import type { Uom } from '../dto/recipe.dto';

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
}
