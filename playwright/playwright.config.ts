import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import { E2E_BASE_URL, E2E_PORT, e2eServerEnv } from './e2e-env';

const ROOT = resolve(__dirname, '..');

/**
 * Bolt 017 (story 006/008, Workbook Steps 29-30): the real UI, server and dummies, end to end.
 * `npm run test:e2e` builds client + server first, then runs `playwright test -c playwright`; the built server serves the built client on
 * weighingms_test (plan decisions 1, 4). The specs share one station, so they run serially.
 */
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  outputDir: resolve(ROOT, 'test-results'),
  reporter: [
    ['list'],
    ['html', { outputFolder: resolve(ROOT, 'evidence/STEP-29-playwright-report'), open: 'never' }],
    [
      './failure-matrix-reporter.ts',
      { output: resolve(ROOT, 'evidence/STEP-30-failure-tests.md') },
    ],
  ],
  use: {
    baseURL: E2E_BASE_URL,
    // Plan decision 1: the installed Google Chrome, no browser download.
    channel: 'chrome',
    viewport: { width: 1280, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: {
    command: 'node dist/main.js',
    cwd: resolve(ROOT, 'server'),
    url: `${E2E_BASE_URL}/api/station/status`,
    env: e2eServerEnv(),
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    // The server logs every injected fault as an error; the tests assert the behaviour instead.
    stderr: 'ignore',
  },
  metadata: { port: E2E_PORT },
});
