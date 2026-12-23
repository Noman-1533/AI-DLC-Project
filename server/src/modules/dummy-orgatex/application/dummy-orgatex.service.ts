import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error';
import { BatchDto, BatchListDto, BatchStatus } from '../dto/batch.dto';
import { SettableStatus } from '../dto/batch-status.dto';
import {
  ConsumptionReceiptDto,
  ConsumptionRequestDto,
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_KEY_PATTERN,
} from '../dto/consumption.dto';
import { RecipeDto } from '../dto/recipe.dto';
import { PostingDto, PostingListDto } from '../dto/training.dto';
import {
  BatchNotPostableError,
  BatchRow,
  DuplicateIdempotencyKeyError,
  OrgatexRepository,
  PostingRow,
} from '../infrastructure/orgatex.repository';
import { readScenario } from '../../../shared/training-scenario/training-scenario';
import { OrgatexFaultState } from './orgatex-fault.state';

/**
 * Dummy OrgaTEX (DB-1): read side, the WEIGHING status mechanism (U-06), the idempotent
 * consumption write-back (FR-17, NFR-5) and the training-only reads/reset (DB-2, DB-6).
 */
@Injectable()
export class DummyOrgatexService {
  constructor(
    private readonly repository: OrgatexRepository,
    private readonly fault: OrgatexFaultState,
  ) {}

  async listBatches(stationId: string): Promise<BatchListDto> {
    const rows = await this.repository.findBatchesByStation(stationId);
    return { items: rows.map(toBatchDto) };
  }

  async getBatch(batchId: string): Promise<BatchDto> {
    return toBatchDto(await this.requireBatch(batchId));
  }

  async getRecipe(batchId: string): Promise<RecipeDto> {
    const batch = await this.requireBatch(batchId);
    const items = await this.repository.findRecipe(batchId);
    return { batchId: batch.batchId, shade: batch.shade, items };
  }

  /**
   * U-06: RELEASED → WEIGHING. Calling it again on a WEIGHING batch is a no-op (resume).
   * QUEUED / CANCELLED → BATCH_NOT_RELEASED; WEIGHED → BATCH_ALREADY_WEIGHED.
   */
  async setStatus(batchId: string, status: SettableStatus): Promise<BatchDto> {
    const batch = await this.requireBatch(batchId);
    if (batch.status === status) return toBatchDto(batch);
    assertPostable(batch.batchId, batch.status);
    const changed = await this.repository.updateStatusIf(batchId, ['RELEASED'], status);
    if (!changed) return this.setStatus(batchId, status); // status moved concurrently: re-evaluate
    return this.getBatch(batchId);
  }

  /**
   * Stores the write-back exactly once per (batchId, Idempotency-Key) and marks the batch WEIGHED.
   * A replay with the same key and body returns the original receipt; a different body → 409.
   */
  async postConsumption(
    batchId: string,
    idempotencyKey: string | undefined,
    request: ConsumptionRequestDto,
  ): Promise<ConsumptionReceiptDto> {
    const key = requireIdempotencyKey(idempotencyKey);
    const batch = await this.requireBatch(batchId);
    const requestHash = hashRequest(request);

    const existing = await this.repository.findPosting(batchId, key);
    if (existing) return replay(existing, requestHash);

    assertPostable(batch.batchId, batch.status);
    try {
      const stored = await this.repository.createPostingAndMarkWeighed({
        batchId,
        idempotencyKey: key,
        requestHash,
        sessionId: request.sessionId,
        operator: request.operator,
        completedAt: new Date(request.completedAt),
        receivedAt: new Date(),
        lines: request.lines.map((line) => ({ ...line })),
      });
      return toReceipt(stored);
    } catch (error) {
      // A concurrent request may have stored this key first. It blocks us on the batch row and
      // leaves the batch WEIGHED (BatchNotPostableError), or, rarely, wins on the unique key
      // (DuplicateIdempotencyKeyError). Either way, its posting is the answer to replay.
      if (error instanceof DuplicateIdempotencyKeyError || error instanceof BatchNotPostableError) {
        const winner = await this.repository.findPosting(batchId, key);
        if (winner) return replay(winner, requestHash);
      }
      if (error instanceof BatchNotPostableError) {
        const current = await this.requireBatch(batchId);
        assertPostable(current.batchId, current.status);
      }
      throw error;
    }
  }

  /** Training read of stored postings (WB-26 evidence). */
  async listPostings(batchId?: string): Promise<PostingListDto> {
    const rows = await this.repository.listPostings(batchId);
    return { items: rows.map(toPostingDto) };
  }

  setFault(
    unavailable: boolean,
    lateResponseMs?: number,
  ): {
    unavailable: boolean;
    lateResponseMs: number;
  } {
    this.fault.set(unavailable);
    if (lateResponseMs !== undefined) this.fault.setLateResponse(lateResponseMs);
    return this.getFault();
  }

  getFault(): { unavailable: boolean; lateResponseMs: number } {
    return { unavailable: this.fault.isUnavailable, lateResponseMs: this.fault.lateResponseMs };
  }

  /** Training reset (DB-2): seed reloaded from the single JSON file, postings gone, fault off. */
  async reset(): Promise<void> {
    await this.repository.reloadScenario(readScenario());
    this.fault.set(false);
    this.fault.setLateResponse(0);
  }

  private async requireBatch(batchId: string): Promise<BatchRow> {
    const row = await this.repository.findBatch(batchId);
    if (!row) {
      throw new DomainError('BATCH_NOT_FOUND', `Batch ${batchId} not found`, { batchId });
    }
    return row;
  }
}

/** Only RELEASED or WEIGHING batches can start weighing or receive consumption. */
function assertPostable(batchId: string, status: BatchStatus): void {
  if (status === 'WEIGHED') {
    throw new DomainError('BATCH_ALREADY_WEIGHED', `Batch ${batchId} is already weighed`, {
      batchId,
      status,
    });
  }
  if (status !== 'RELEASED' && status !== 'WEIGHING') {
    throw new DomainError('BATCH_NOT_RELEASED', 'Batch not released', { batchId, status });
  }
}

function requireIdempotencyKey(key: string | undefined): string {
  if (key === undefined || !IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new DomainError('VALIDATION_FAILED', 'Request validation failed', {
      fields: [
        {
          field: IDEMPOTENCY_KEY_HEADER,
          constraints: [`${IDEMPOTENCY_KEY_HEADER} header must be 1-128 visible ASCII characters`],
        },
      ],
    });
  }
  return key;
}

function replay(posting: PostingRow, requestHash: string): ConsumptionReceiptDto {
  if (posting.requestHash !== requestHash) {
    throw new DomainError(
      'IDEMPOTENCY_CONFLICT',
      'Idempotency-Key was already used with a different request',
      { batchId: posting.batchId, idempotencyKey: posting.idempotencyKey },
    );
  }
  return toReceipt(posting);
}

/** SHA-256 of the canonical JSON (object keys sorted), so key order never matters. */
export function hashRequest(request: ConsumptionRequestDto): string {
  return createHash('sha256').update(canonicalJson(request)).digest('hex');
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function toReceipt(posting: PostingRow): ConsumptionReceiptDto {
  return {
    postingId: posting.postingId,
    batchId: posting.batchId,
    receivedAt: posting.receivedAt.toISOString(),
  };
}

function toPostingDto({ requestHash: _requestHash, ...posting }: PostingRow): PostingDto {
  return {
    ...posting,
    completedAt: posting.completedAt.toISOString(),
    receivedAt: posting.receivedAt.toISOString(),
  };
}

function toBatchDto(row: BatchRow): BatchDto {
  return { ...row, releasedAt: row.releasedAt ? row.releasedAt.toISOString() : null };
}
