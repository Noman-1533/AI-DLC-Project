import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DUMMY_SCANNER_ADAPTER_OPTIONS,
  DummyScannerAdapter,
} from '../src/modules/scanner-gateway/dummy-scanner.adapter';
import { SCANNER_GATEWAY, ScannerGateway } from '../src/modules/scanner-gateway/scanner.gateway';
import { createTestApp } from './test-app';

describe('SCANNER_GATEWAY over the real HTTP training contract (story 002/004 AC1, AC3, AC4)', () => {
  let app: INestApplication;
  let gateway: ScannerGateway;
  let base: string;

  const post = (path: string, body?: object) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    base = `http://127.0.0.1:${port}/api`;
    gateway = new DummyScannerAdapter({ baseUrl: base, timeoutMs: 1000 });
  });
  beforeEach(async () => {
    await post('/_sim/reset');
  });
  afterAll(async () => {
    await app.close();
  });

  it('binds SCANNER_GATEWAY to DummyScannerAdapter configured from SCANNER_BASE_URL / SCANNER_TIMEOUT_MS', () => {
    expect(app.get(SCANNER_GATEWAY)).toBeInstanceOf(DummyScannerAdapter);
    expect(app.get(DUMMY_SCANNER_ADAPTER_OPTIONS)).toEqual({
      baseUrl: process.env.SCANNER_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}/api`,
      timeoutMs: Number(process.env.SCANNER_TIMEOUT_MS ?? 1000),
    });
  });

  it('reports online, then offline under the fault, then online again', async () => {
    await expect(gateway.getStatus()).resolves.toEqual({ online: true, lastScan: null });
    await post('/_sim/scanner/fault', { offline: true });
    await expect(gateway.getStatus()).resolves.toMatchObject({ online: false });
    await post('/_sim/scanner/fault', { offline: false });
    await expect(gateway.getStatus()).resolves.toMatchObject({ online: true });
  });

  it('shows the last injected scan', async () => {
    await post('/_sim/scanner/scan', { code: 'DYE-4471' });
    await expect(gateway.getStatus()).resolves.toMatchObject({
      lastScan: { code: 'DYE-4471' },
    });
  });

  it('maps an unreachable scanner service to SCANNER_UNAVAILABLE (503)', async () => {
    const offline = new DummyScannerAdapter({ baseUrl: 'http://127.0.0.1:9/api', timeoutMs: 500 });
    await expect(offline.getStatus()).rejects.toMatchObject({
      code: 'SCANNER_UNAVAILABLE',
      httpStatus: 503,
    });
  });
});
