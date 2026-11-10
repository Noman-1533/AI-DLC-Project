import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError, ErrorCode } from '../../shared/errors/domain-error';
import {
  OrgatexBatch,
  OrgatexConsumption,
  OrgatexConsumptionReceipt,
  OrgatexGateway,
  OrgatexRecipe,
} from './orgatex.gateway';

export interface DummyOrgatexAdapterOptions {
  /** e.g. http://localhost:3000/api (ORGATEX_BASE_URL) */
  baseUrl: string;
  /** Request timeout (ORGATEX_TIMEOUT_MS, default 2000). */
  timeoutMs: number;
}

export const DUMMY_ORGATEX_ADAPTER_OPTIONS = Symbol('DUMMY_ORGATEX_ADAPTER_OPTIONS');

/** Business answers from OrgaTEX that WeighingMS must see as such (not as an outage). */
const PASS_THROUGH_CODES: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'VALIDATION_FAILED',
  'BATCH_NOT_FOUND',
  'BATCH_NOT_RELEASED',
  'BATCH_ALREADY_WEIGHED',
  'IDEMPOTENCY_CONFLICT',
]);

interface CallOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
  /** Set when the path names one batch: a bare 404 then means BATCH_NOT_FOUND. */
  batchId?: string;
}

/**
 * Talks to the Dummy OrgaTEX over its HTTP training contract (SC-1) - never to its schema.
 * Error mapping (IR-09):
 * - 400 / 404 / 409 carrying a known business code → that code (e.g. BATCH_NOT_RELEASED);
 * - 404 on a batch path without a code → BATCH_NOT_FOUND;
 * - network error, timeout, 5xx or any other unexpected response → ORGATEX_UNAVAILABLE (503),
 *   logged with method, URL and reason.
 */
@Injectable()
export class DummyOrgatexAdapter implements OrgatexGateway {
  private readonly logger = new Logger(DummyOrgatexAdapter.name);

  constructor(
    @Inject(DUMMY_ORGATEX_ADAPTER_OPTIONS) private readonly options: DummyOrgatexAdapterOptions,
  ) {}

  async listBatches(stationId: string): Promise<OrgatexBatch[]> {
    const path = `/batches?stationId=${encodeURIComponent(stationId)}`;
    const body = await this.call<{ items: OrgatexBatch[] }>(path);
    if (!Array.isArray(body.items)) throw this.unavailable('GET', path, 'malformed response');
    return body.items;
  }

  getBatch(batchId: string): Promise<OrgatexBatch> {
    return this.call<OrgatexBatch>(batchPath(batchId), { batchId });
  }

  async getRecipe(batchId: string): Promise<OrgatexRecipe> {
    const path = `${batchPath(batchId)}/recipe`;
    const body = await this.call<OrgatexRecipe>(path, { batchId });
    if (!Array.isArray(body.items)) throw this.unavailable('GET', path, 'malformed response');
    return body;
  }

  setBatchWeighing(batchId: string): Promise<OrgatexBatch> {
    return this.call<OrgatexBatch>(`${batchPath(batchId)}/status`, {
      method: 'POST',
      body: { status: 'WEIGHING' },
      batchId,
    });
  }

  async postConsumption(
    batchId: string,
    idempotencyKey: string,
    consumption: OrgatexConsumption,
  ): Promise<OrgatexConsumptionReceipt> {
    const path = `${batchPath(batchId)}/consumption`;
    const receipt = await this.call<OrgatexConsumptionReceipt>(path, {
      method: 'POST',
      body: consumption,
      headers: { 'Idempotency-Key': idempotencyKey },
      batchId,
    });
    if (typeof receipt.postingId !== 'string' || typeof receipt.receivedAt !== 'string') {
      throw this.unavailable('POST', path, 'malformed response');
    }
    return receipt;
  }

  private async call<T>(path: string, options: CallOptions = {}): Promise<T> {
    const method = options.method ?? 'GET';
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          accept: 'application/json',
          ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...options.headers,
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      throw this.unavailable(method, path, reason);
    }

    // One debug line per OrgaTEX call: shows which /api/batches… calls a station request made.
    this.logger.debug(`${method} ${path} -> ${response.status}`);
    if (!response.ok) {
      throw await this.toError(method, path, response, options.batchId);
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw this.unavailable(method, path, 'invalid JSON');
    }
  }

  private async toError(
    method: string,
    path: string,
    response: Response,
    batchId: string | undefined,
  ): Promise<DomainError> {
    if ([400, 404, 409].includes(response.status)) {
      const error = await readErrorBody(response);
      if (error && PASS_THROUGH_CODES.has(error.code as ErrorCode)) {
        return new DomainError(error.code as ErrorCode, error.message, error.details);
      }
      if (response.status === 404 && batchId !== undefined) {
        return new DomainError('BATCH_NOT_FOUND', `Batch ${batchId} not found`, { batchId });
      }
    }
    return this.unavailable(method, path, `HTTP ${response.status}`);
  }

  private unavailable(method: string, path: string, reason: string): DomainError {
    this.logger.error(`OrgaTEX call failed: ${method} ${this.options.baseUrl}${path} - ${reason}`);
    return new DomainError('ORGATEX_UNAVAILABLE', 'OrgaTEX is unavailable', { reason });
  }
}

function batchPath(batchId: string): string {
  return `/batches/${encodeURIComponent(batchId)}`;
}

interface ErrorBody {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

/** Reads `{ error: { code, message, details } }`; null when the body is not in that format. */
async function readErrorBody(response: Response): Promise<ErrorBody | null> {
  try {
    const body = (await response.json()) as { error?: Partial<ErrorBody> };
    const error = body?.error;
    if (!error || typeof error.code !== 'string') return null;
    return {
      code: error.code,
      message: typeof error.message === 'string' ? error.message : error.code,
      details: error.details && typeof error.details === 'object' ? error.details : {},
    };
  } catch {
    return null;
  }
}
