import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { OrgatexBatch, OrgatexGateway, OrgatexRecipe } from './orgatex.gateway';

export interface DummyOrgatexAdapterOptions {
  /** e.g. http://localhost:3000/api (ORGATEX_BASE_URL) */
  baseUrl: string;
  /** Request timeout (ORGATEX_TIMEOUT_MS, default 2000). */
  timeoutMs: number;
}

export const DUMMY_ORGATEX_ADAPTER_OPTIONS = Symbol('DUMMY_ORGATEX_ADAPTER_OPTIONS');

/**
 * Talks to the Dummy OrgaTEX over its HTTP training contract (SC-1) - never to its schema.
 * Error mapping (IR-09): 404 → BATCH_NOT_FOUND; network error, timeout, 5xx or any other
 * unexpected response → ORGATEX_UNAVAILABLE (503), logged with URL and status.
 */
@Injectable()
export class DummyOrgatexAdapter implements OrgatexGateway {
  private readonly logger = new Logger(DummyOrgatexAdapter.name);

  constructor(
    @Inject(DUMMY_ORGATEX_ADAPTER_OPTIONS) private readonly options: DummyOrgatexAdapterOptions,
  ) {}

  async listBatches(stationId: string): Promise<OrgatexBatch[]> {
    const body = await this.get<{ items: OrgatexBatch[] }>(
      `/batches?stationId=${encodeURIComponent(stationId)}`,
    );
    if (!Array.isArray(body.items)) throw this.unavailable('/batches', 'malformed response');
    return body.items;
  }

  getBatch(batchId: string): Promise<OrgatexBatch> {
    return this.get<OrgatexBatch>(`/batches/${encodeURIComponent(batchId)}`, batchId);
  }

  async getRecipe(batchId: string): Promise<OrgatexRecipe> {
    const path = `/batches/${encodeURIComponent(batchId)}/recipe`;
    const body = await this.get<OrgatexRecipe>(path, batchId);
    if (!Array.isArray(body.items)) throw this.unavailable(path, 'malformed response');
    return body;
  }

  private async get<T>(path: string, batchId?: string): Promise<T> {
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      throw this.unavailable(path, reason);
    }

    if (response.status === 404 && batchId !== undefined) {
      throw new DomainError('BATCH_NOT_FOUND', `Batch ${batchId} not found`, { batchId });
    }
    if (!response.ok) {
      throw this.unavailable(path, `HTTP ${response.status}`);
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw this.unavailable(path, 'invalid JSON');
    }
  }

  private unavailable(path: string, reason: string): DomainError {
    this.logger.error(`OrgaTEX call failed: GET ${this.options.baseUrl}${path} - ${reason}`);
    return new DomainError('ORGATEX_UNAVAILABLE', 'OrgaTEX is unavailable', { reason });
  }
}
