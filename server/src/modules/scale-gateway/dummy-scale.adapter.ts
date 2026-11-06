import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { Scale, ScaleGateway, ScaleStatus, WeightReading } from './scale.gateway';

export interface DummyScaleAdapterOptions {
  /** e.g. http://localhost:3000/api (SCALE_BASE_URL) */
  baseUrl: string;
  /** Request timeout (SCALE_TIMEOUT_MS, default 1000). */
  timeoutMs: number;
}

export const DUMMY_SCALE_ADAPTER_OPTIONS = Symbol('DUMMY_SCALE_ADAPTER_OPTIONS');

/**
 * Talks to the Dummy Scale over its HTTP training contract (SC-1) - never to its module.
 * Error mapping: 404 on a scale path → SCALE_NOT_FOUND; network error, timeout, 5xx or any other
 * unexpected response → SCALE_UNAVAILABLE (503), logged with method, URL and reason.
 * Offline/stale detection within 2 s is added in bolt 004.
 */
@Injectable()
export class DummyScaleAdapter implements ScaleGateway {
  private readonly logger = new Logger(DummyScaleAdapter.name);

  constructor(
    @Inject(DUMMY_SCALE_ADAPTER_OPTIONS) private readonly options: DummyScaleAdapterOptions,
  ) {}

  async listScales(): Promise<Scale[]> {
    const body = await this.call<{ items?: unknown }>('GET', '/scales');
    if (!Array.isArray(body?.items)) throw this.unavailable('GET', '/scales', 'malformed response');
    return body.items as Scale[];
  }

  async getStatus(scaleId: string): Promise<ScaleStatus> {
    const path = `${scalePath(scaleId)}/status`;
    const body = await this.call<Partial<ScaleStatus> | null>('GET', path, scaleId);
    if (typeof body?.online !== 'boolean' || typeof body.isStable !== 'boolean') {
      throw this.unavailable('GET', path, 'malformed response');
    }
    return body as ScaleStatus;
  }

  readWeight(scaleId: string): Promise<WeightReading> {
    return this.reading('GET', `${scalePath(scaleId)}/weight`, scaleId);
  }

  tare(scaleId: string): Promise<WeightReading> {
    return this.reading('POST', `${scalePath(scaleId)}/tare`, scaleId);
  }

  private async reading(method: string, path: string, scaleId: string): Promise<WeightReading> {
    const body = await this.call<Partial<WeightReading> | null>(method, path, scaleId);
    if (!Number.isInteger(body?.weightMg) || typeof body?.isStable !== 'boolean') {
      throw this.unavailable(method, path, 'malformed response');
    }
    return body as WeightReading;
  }

  private async call<T>(method: string, path: string, scaleId?: string): Promise<T> {
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      throw this.unavailable(method, path, reason);
    }

    if (response.status === 404 && scaleId !== undefined) {
      throw new DomainError('SCALE_NOT_FOUND', `Scale ${scaleId} not found`, { scaleId });
    }
    if (!response.ok) throw this.unavailable(method, path, `HTTP ${response.status}`);
    try {
      return (await response.json()) as T;
    } catch {
      throw this.unavailable(method, path, 'invalid JSON');
    }
  }

  private unavailable(method: string, path: string, reason: string): DomainError {
    this.logger.error(`Scale call failed: ${method} ${this.options.baseUrl}${path} - ${reason}`);
    return new DomainError('SCALE_UNAVAILABLE', 'Scale is unavailable', { reason });
  }
}

function scalePath(scaleId: string): string {
  return `/scales/${encodeURIComponent(scaleId)}`;
}
