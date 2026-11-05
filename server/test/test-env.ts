import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

/**
 * Every Jest worker (and the global setup) talks to the isolated `weighingms_test` database,
 * never the development one.
 */
export function useTestEnvironment(): void {
  loadEnv({ path: resolve(__dirname, '..', '..', '.env'), quiet: true });
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) throw new Error('DATABASE_URL_TEST is not set (see .env.example)');
  process.env.DATABASE_URL = testUrl;
}

useTestEnvironment();
