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
}

function requireString(value: unknown, name: string): string {
  const s = optionalString(value);
  if (s === undefined) throw new Error(`Environment variable ${name} is required`);
  return s;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function toPositiveInt(value: unknown, name: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer`);
  }
  return n;
}
