import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { useTestEnvironment } from './test-env';

/** Once per Jest run: bring `weighingms_test` to the latest migration and load the seed. */
export default function globalSetup(): void {
  useTestEnvironment();
  const options = { cwd: resolve(__dirname, '..'), env: process.env, stdio: 'pipe' } as const;
  execSync('npx prisma migrate deploy', options);
  execSync('npx prisma db seed', options);
}
