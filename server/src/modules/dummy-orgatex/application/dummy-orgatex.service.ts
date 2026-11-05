import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error';
import { BatchDto, BatchListDto } from '../dto/batch.dto';
import { RecipeDto } from '../dto/recipe.dto';
import { BatchRow, OrgatexRepository } from '../infrastructure/orgatex.repository';

/** Dummy OrgaTEX read side (DB-1 read part). Status writes and faults arrive in bolt 002. */
@Injectable()
export class DummyOrgatexService {
  constructor(private readonly repository: OrgatexRepository) {}

  async listBatches(stationId: string): Promise<BatchListDto> {
    const rows = await this.repository.findBatchesByStation(stationId);
    return { items: rows.map(toBatchDto) };
  }

  async getBatch(batchId: string): Promise<BatchDto> {
    const row = await this.repository.findBatch(batchId);
    if (!row) throw batchNotFound(batchId);
    return toBatchDto(row);
  }

  async getRecipe(batchId: string): Promise<RecipeDto> {
    const batch = await this.repository.findBatch(batchId);
    if (!batch) throw batchNotFound(batchId);
    const items = await this.repository.findRecipe(batchId);
    return { batchId: batch.batchId, shade: batch.shade, items };
  }
}

function toBatchDto(row: BatchRow): BatchDto {
  return { ...row, releasedAt: row.releasedAt ? row.releasedAt.toISOString() : null };
}

function batchNotFound(batchId: string): DomainError {
  return new DomainError('BATCH_NOT_FOUND', `Batch ${batchId} not found`, { batchId });
}
