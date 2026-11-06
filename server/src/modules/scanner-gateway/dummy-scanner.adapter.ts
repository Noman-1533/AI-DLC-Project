import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { ScannerGateway, ScannerStatus } from './scanner.gateway';

export interface DummyScannerAdapterOptions {
  /** e.g. http://localhost:3000/api (SCANNER_BASE_URL) */
  baseUrl: string;
  /** Request timeout (SCANNER_TIMEOUT_MS, default 1000). */
  timeoutMs: number;
}

export const DUMMY_SCANNER_ADAPTER_OPTIONS = Symbol('DUMMY_SCANNER_ADAPTER_OPTIONS');

/**
 * Reads the Dummy Scanner's status over its HTTP training contract (SC-1). A network error,
 * timeout, non-2xx answer or malformed body → SCANNER_UNAVAILABLE (503), logged with the reason.
 */
@Injectable()
export class DummyScannerAdapter implements ScannerGateway {
  private readonly logger = new Logger(DummyScannerAdapter.name);

  constructor(
    @Inject(DUMMY_SCANNER_ADAPTER_OPTIONS) private readonly options: DummyScannerAdapterOptions,
  ) {}

  async getStatus(): Promise<ScannerStatus> {
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/scanner/status`;
    let body: Partial<ScannerStatus> | null;
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      body = (await response.json()) as Partial<ScannerStatus> | null;
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      throw this.unavailable(url, reason);
    }
    if (typeof body?.online !== 'boolean') throw this.unavailable(url, 'malformed response');
    return { online: body.online, lastScan: body.lastScan ?? null };
  }

  private unavailable(url: string, reason: string): DomainError {
    this.logger.error(`Scanner call failed: GET ${url} - ${reason}`);
    return new DomainError('SCANNER_UNAVAILABLE', 'Scanner is unavailable', { reason });
  }
}
