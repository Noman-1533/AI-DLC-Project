import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Typed, validated environment (from the repository-root `.env`; see `.env.example`). */
export interface AppEnv {
  PORT: number;
  DATABASE_URL: string;
  ORGATEX_BASE_URL: string;
  ORGATEX_TIMEOUT_MS: number;
  SCALE_BASE_URL: string;
  SCALE_TIMEOUT_MS: number;
  SCANNER_BASE_URL: string;
  SCANNER_TIMEOUT_MS: number;
  PRINTER_BASE_URL: string;
  PRINTER_TIMEOUT_MS: number;
  STATION_ID: string;
  SCALE_THRESHOLD_MG: number;
  STATION_STATUS_TIMEOUT_MS: number;
  REQUIRE_DYESTUFF_SCAN: boolean;
  TICKET_HEADER: string;
}

/** Used by `ConfigModule.forRoot({ validate })`: fails fast at boot on a bad environment. */
export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const port = toPositiveInt(raw.PORT ?? '3000', 'PORT');
  const databaseUrl = requireString(raw.DATABASE_URL, 'DATABASE_URL');
  return {
    PORT: port,
    DATABASE_URL: databaseUrl,
    ORGATEX_BASE_URL: optionalString(raw.ORGATEX_BASE_URL) ?? `http://localhost:${port}/api`,
    ORGATEX_TIMEOUT_MS: toPositiveInt(raw.ORGATEX_TIMEOUT_MS ?? '2000', 'ORGATEX_TIMEOUT_MS'),
    SCALE_BASE_URL: optionalString(raw.SCALE_BASE_URL) ?? `http://localhost:${port}/api`,
    SCALE_TIMEOUT_MS: toPositiveInt(raw.SCALE_TIMEOUT_MS ?? '1000', 'SCALE_TIMEOUT_MS'),
    SCANNER_BASE_URL: optionalString(raw.SCANNER_BASE_URL) ?? `http://localhost:${port}/api`,
    SCANNER_TIMEOUT_MS: toPositiveInt(raw.SCANNER_TIMEOUT_MS ?? '1000', 'SCANNER_TIMEOUT_MS'),
    PRINTER_BASE_URL: optionalString(raw.PRINTER_BASE_URL) ?? `http://localhost:${port}/api`,
    PRINTER_TIMEOUT_MS: toPositiveInt(raw.PRINTER_TIMEOUT_MS ?? '2000', 'PRINTER_TIMEOUT_MS'),
    STATION_ID: optionalString(raw.STATION_ID) ?? 'STN-01',
    SCALE_THRESHOLD_MG: toPositiveInt(raw.SCALE_THRESHOLD_MG ?? '2000000', 'SCALE_THRESHOLD_MG'),
    STATION_STATUS_TIMEOUT_MS: toPositiveInt(
      raw.STATION_STATUS_TIMEOUT_MS ?? '1500',
      'STATION_STATUS_TIMEOUT_MS',
    ),
    REQUIRE_DYESTUFF_SCAN: toBoolean(raw.REQUIRE_DYESTUFF_SCAN ?? 'false', 'REQUIRE_DYESTUFF_SCAN'),
    TICKET_HEADER: toTicketHeader(raw.TICKET_HEADER),
  };
}

@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  get port(): number {
    return this.config.get('PORT', { infer: true });
  }
  get databaseUrl(): string {
    return this.config.get('DATABASE_URL', { infer: true });
  }
  get orgatexBaseUrl(): string {
    return this.config.get('ORGATEX_BASE_URL', { infer: true });
  }
  get orgatexTimeoutMs(): number {
    return this.config.get('ORGATEX_TIMEOUT_MS', { infer: true });
  }
  get scaleBaseUrl(): string {
    return this.config.get('SCALE_BASE_URL', { infer: true });
  }
  get scaleTimeoutMs(): number {
    return this.config.get('SCALE_TIMEOUT_MS', { infer: true });
  }
  get scannerBaseUrl(): string {
    return this.config.get('SCANNER_BASE_URL', { infer: true });
  }
  get scannerTimeoutMs(): number {
    return this.config.get('SCANNER_TIMEOUT_MS', { infer: true });
  }
  get printerBaseUrl(): string {
    return this.config.get('PRINTER_BASE_URL', { infer: true });
  }
  get printerTimeoutMs(): number {
    return this.config.get('PRINTER_TIMEOUT_MS', { infer: true });
  }
  get stationId(): string {
    return this.config.get('STATION_ID', { infer: true });
  }
  /** D-01 / NFR-15: targets up to this go to the precision scale, above it to the floor scale. */
  get scaleThresholdMg(): number {
    return this.config.get('SCALE_THRESHOLD_MG', { infer: true });
  }
  /** Story 013: each station-status check gives up after this long. */
  get stationStatusTimeoutMs(): number {
    return this.config.get('STATION_STATUS_TIMEOUT_MS', { infer: true });
  }
  /** D-09 IdentityPolicy (bolt 010): true → only a VERIFIED component can be confirmed. */
  get requireDyestuffScan(): boolean {
    return this.config.get('REQUIRE_DYESTUFF_SCAN', { infer: true });
  }
  /** NFR-15 / IR-16 (bolt 015): the first line of the weighing ticket. */
  get ticketHeader(): string {
    return this.config.get('TICKET_HEADER', { infer: true });
  }
}

/** The ticket header: 1-80 characters, no control characters (the printer's own limits). */
export const DEFAULT_TICKET_HEADER = 'FCI DYEING \u2014 WEIGHING TICKET';
function toTicketHeader(value: unknown): string {
  const header = optionalString(value) ?? DEFAULT_TICKET_HEADER;
  if (!/^[^\p{Cc}]{1,80}$/u.test(header)) {
    throw new Error(
      'Environment variable TICKET_HEADER must be 1-80 characters, no control characters',
    );
  }
  return header;
}

function requireString(value: unknown, name: string): string {
  const s = optionalString(value);
  if (s === undefined) throw new Error(`Environment variable ${name} is required`);
  return s;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/** Strict: exactly `true` or `false` (any case, trimmed); anything else stops the boot. */
function toBoolean(value: unknown, name: string): boolean {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : value;
  if (s === 'true') return true;
  if (s === 'false') return false;
  throw new Error(`Environment variable ${name} must be true or false`);
}

function toPositiveInt(value: unknown, name: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer`);
  }
  return n;
}
