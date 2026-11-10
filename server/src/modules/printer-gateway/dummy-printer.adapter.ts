import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError, type ErrorDetails } from '../../shared/errors/domain-error';
import { PrinterGateway, PrinterStatus, PrintReceipt, PrintTicket } from './printer.gateway';

export interface DummyPrinterAdapterOptions {
  /** e.g. http://localhost:3000/api (PRINTER_BASE_URL) */
  baseUrl: string;
  /** Request timeout (PRINTER_TIMEOUT_MS, default 2000). */
  timeoutMs: number;
}

export const DUMMY_PRINTER_ADAPTER_OPTIONS = Symbol('DUMMY_PRINTER_ADAPTER_OPTIONS');

/** Thrown inside a call when the printer answered 400: the ticket itself was rejected. */
class TicketRejected extends Error {
  constructor(readonly details: ErrorDetails) {
    super('ticket rejected');
  }
}

/**
 * Talks to the Dummy Printer over its HTTP training contract (SC-1). Error mapping (plan
 * decision 4):
 * - 400 → VALIDATION_FAILED with the printer's details (the ticket is wrong; retrying can't help);
 * - network error, timeout, any other non-2xx answer, malformed body → PRINTER_UNAVAILABLE (503).
 * No state and no automatic retry: Retry is the operator's action (story AC3, bolt 015).
 */
@Injectable()
export class DummyPrinterAdapter implements PrinterGateway {
  private readonly logger = new Logger(DummyPrinterAdapter.name);

  constructor(
    @Inject(DUMMY_PRINTER_ADAPTER_OPTIONS) private readonly options: DummyPrinterAdapterOptions,
  ) {}

  async printTicket(ticket: PrintTicket): Promise<PrintReceipt> {
    const body = await this.call('POST', '/tickets', ticket);
    if (!isReceipt(body)) throw this.unavailable('POST', '/tickets', 'malformed response');
    return {
      ticketId: body.ticketId,
      batchId: body.batchId,
      receivedAt: body.receivedAt,
      content: body.content,
    };
  }

  async getStatus(): Promise<PrinterStatus> {
    const body = (await this.call('GET', '/printer/status')) as Partial<PrinterStatus> | null;
    if (typeof body?.online !== 'boolean') {
      throw this.unavailable('GET', '/printer/status', 'malformed response');
    }
    return { online: body.online };
  }

  private async call(method: 'GET' | 'POST', path: string, payload?: unknown): Promise<unknown> {
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}${path}`;
    try {
      const response = await fetch(url, {
        method,
        headers:
          payload === undefined
            ? { accept: 'application/json' }
            : { accept: 'application/json', 'content-type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
      // Only a sent ticket can be rejected; a 400 on any other call is an outage like the rest.
      if (response.status === 400 && payload !== undefined) {
        throw new TicketRejected(await rejectionDetails(response));
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (error instanceof TicketRejected) {
        this.logger.warn(`Printer rejected the ticket: ${method} ${url}`);
        throw new DomainError(
          'VALIDATION_FAILED',
          'The printer rejected the ticket',
          error.details,
        );
      }
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      throw this.unavailable(method, path, reason);
    }
  }

  private unavailable(method: string, path: string, reason: string): DomainError {
    this.logger.error(`Printer call failed: ${method} ${path} - ${reason}`);
    return new DomainError('PRINTER_UNAVAILABLE', 'Printer is unavailable', { reason });
  }
}

/** The `details` of the printer's error envelope, or nothing when the body isn't one. */
async function rejectionDetails(response: Response): Promise<ErrorDetails> {
  try {
    const body = (await response.json()) as { error?: { details?: unknown } } | null;
    const details = body?.error?.details;
    return typeof details === 'object' && details !== null ? (details as ErrorDetails) : {};
  } catch {
    return {};
  }
}

function isReceipt(body: unknown): body is PrintReceipt {
  if (typeof body !== 'object' || body === null) return false;
  const r = body as Record<string, unknown>;
  return (
    typeof r.ticketId === 'string' &&
    typeof r.batchId === 'string' &&
    typeof r.content === 'string' &&
    typeof r.receivedAt === 'string' &&
    !Number.isNaN(Date.parse(r.receivedAt))
  );
}
