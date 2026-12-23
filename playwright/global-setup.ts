import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { testDatabaseUrl } from './e2e-env';

/** Once per run, as the Jest global set-up: weighingms_test at the latest migration, seed loaded. */
export default function globalSetup(): void {
  const options = {
    cwd: resolve(__dirname, '..', 'server'),
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: 'pipe',
  } as const;
  execSync('npx prisma migrate deploy', options);
  execSync('npx prisma db seed', options);
}
