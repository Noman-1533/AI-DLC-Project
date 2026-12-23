import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

/**
 * Plan decision 4: the server under test listens on 3987 (3000 is Docker, 5173 Vite, 3988 the
 * manual evidence runs) and talks to the dummies inside itself, on weighingms_test only.
 */
export const E2E_PORT = 3987;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_API = `${E2E_BASE_URL}/api`;

/** Loads `.env` and returns the test database URL; refuses anything but weighingms_test. */
export function testDatabaseUrl(): string {
  loadEnv({ path: resolve(__dirname, '..', '.env'), quiet: true });
  const url = process.env.DATABASE_URL_TEST;
  if (!url?.includes('weighingms_test')) {
    throw new Error('DATABASE_URL_TEST must point at weighingms_test (see .env.example)');
  }
  return url;
}

/** The environment of the built server under test. */
export function e2eServerEnv(): Record<string, string> {
  return {
    DATABASE_URL: testDatabaseUrl(),
    PORT: String(E2E_PORT),
    ORGATEX_BASE_URL: E2E_API,
    SCALE_BASE_URL: E2E_API,
    SCANNER_BASE_URL: E2E_API,
    PRINTER_BASE_URL: E2E_API,
    REQUIRE_DYESTUFF_SCAN: 'false',
  };
}
