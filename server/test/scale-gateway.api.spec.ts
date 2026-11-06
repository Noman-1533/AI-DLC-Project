import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DUMMY_SCALE_ADAPTER_OPTIONS,
  DummyScaleAdapter,
} from '../src/modules/scale-gateway/dummy-scale.adapter';
import { SCALE_GATEWAY, ScaleGateway } from '../src/modules/scale-gateway/scale.gateway';
import { createTestApp } from './test-app';

describe('SCALE_GATEWAY over the real HTTP training contract (story 002/001 AC6, SC-1)', () => {
  let app: INestApplication;
  let gateway: ScaleGateway;
  let base: string;

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    base = `http://127.0.0.1:${port}/api`;
    // Same adapter class the DI container binds, pointed at this test server's random port.
    gateway = new DummyScaleAdapter({ baseUrl: base, timeoutMs: 1000 });
  });
  beforeEach(async () => {
    await fetch(`${base}/_sim/reset`, { method: 'POST' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('binds SCALE_GATEWAY to DummyScaleAdapter configured from SCALE_BASE_URL / SCALE_TIMEOUT_MS', () => {
    expect(app.get(SCALE_GATEWAY)).toBeInstanceOf(DummyScaleAdapter);
    expect(app.get(DUMMY_SCALE_ADAPTER_OPTIONS)).toEqual({
      baseUrl: process.env.SCALE_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}/api`,
      timeoutMs: Number(process.env.SCALE_TIMEOUT_MS ?? 1000),
    });
  });

  it('lists the scales and reads status', async () => {
    const scales = await gateway.listScales();
    expect(scales.map((s) => s.scaleId)).toEqual(['scale-3kg', 'scale-32kg']);
    await expect(gateway.getStatus('scale-32kg')).resolves.toEqual({
      scaleId: 'scale-32kg',
      online: true,
      isStable: true,
    });
  });

  it('reads the live weight and tares through the contract', async () => {
    await fetch(`${base}/_sim/scales/scale-3kg/set-weight`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ weightMg: 214000 }),
    });
    await expect(gateway.readWeight('scale-3kg')).resolves.toMatchObject({
      scaleId: 'scale-3kg',
      weightMg: 214000,
      isStable: true,
    });
    await expect(gateway.tare('scale-3kg')).resolves.toMatchObject({ weightMg: 0 });
    await expect(gateway.readWeight('scale-3kg')).resolves.toMatchObject({ weightMg: 0 });
  });

  it('maps a 404 to SCALE_NOT_FOUND', async () => {
    await expect(gateway.readWeight('scale-99')).rejects.toMatchObject({
      code: 'SCALE_NOT_FOUND',
      details: { scaleId: 'scale-99' },
    });
  });

  it('maps an unreachable scale service to SCALE_UNAVAILABLE (503)', async () => {
    const offline = new DummyScaleAdapter({ baseUrl: 'http://127.0.0.1:9/api', timeoutMs: 500 });
    await expect(offline.readWeight('scale-3kg')).rejects.toMatchObject({
      code: 'SCALE_UNAVAILABLE',
      httpStatus: 503,
    });
  });
});
