import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DUMMY_SCALE_ADAPTER_OPTIONS,
  DummyScaleAdapter,
} from '../src/modules/scale-gateway/dummy-scale.adapter';
import { SCALE_GATEWAY, ScaleGateway } from '../src/modules/scale-gateway/scale.gateway';
import { createTestApp, FakeClock } from './test-app';

describe('SCALE_GATEWAY over the real HTTP training contract (stories 002/001 AC6, 002/003, SC-1)', () => {
  let app: INestApplication;
  let gateway: ScaleGateway;
  let base: string;
  const clock = new FakeClock();

  const post = (path: string, body?: object) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  const fault = (scaleId: string, body: object) => post(`/_sim/scales/${scaleId}/fault`, body);

  beforeAll(async () => {
    app = await createTestApp({ clock });
    await app.listen(0);
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    base = `http://127.0.0.1:${port}/api`;
    // Same adapter class the DI container binds, pointed at this test server's random port and
    // sharing its fake clock (the dummy and WeighingMS run in one process).
    gateway = new DummyScaleAdapter({ baseUrl: base, timeoutMs: 1000 }, clock);
  });
  beforeEach(async () => {
    await post('/_sim/reset');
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
    await post('/_sim/scales/scale-3kg/set-weight', { weightMg: 214000 });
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
    const offline = new DummyScaleAdapter(
      { baseUrl: 'http://127.0.0.1:9/api', timeoutMs: 500 },
      clock,
    );
    await expect(offline.readWeight('scale-3kg')).rejects.toMatchObject({
      code: 'SCALE_UNAVAILABLE',
      httpStatus: 503,
    });
  });

  describe('offline detection (story 003)', () => {
    it('offline fault: SCALE_UNAVAILABLE at once and status offline; the other scale is unaffected', async () => {
      await post('/_sim/scales/scale-3kg/set-weight', { weightMg: 94000 });
      await fault('scale-3kg', { offline: true });

      await expect(gateway.readWeight('scale-3kg')).rejects.toMatchObject({
        code: 'SCALE_UNAVAILABLE',
      });
      await expect(gateway.tare('scale-3kg')).rejects.toMatchObject({ code: 'SCALE_UNAVAILABLE' });
      await expect(gateway.getStatus('scale-3kg')).resolves.toMatchObject({ online: false });
      await expect(gateway.getStatus('scale-32kg')).resolves.toMatchObject({ online: true });
      await expect(gateway.readWeight('scale-32kg')).resolves.toMatchObject({ weightMg: 0 });
    });

    it('stale fault: fresh until 2 000 ms, offline at 2 001 ms', async () => {
      await post('/_sim/scales/scale-3kg/set-weight', { weightMg: 94000 });
      await fault('scale-3kg', { stale: true });

      clock.advance(2000);
      await expect(gateway.readWeight('scale-3kg')).resolves.toMatchObject({ weightMg: 94000 });
      await expect(gateway.getStatus('scale-3kg')).resolves.toMatchObject({ online: true });

      clock.advance(1);
      await expect(gateway.readWeight('scale-3kg')).rejects.toMatchObject({
        code: 'SCALE_UNAVAILABLE',
        details: { reason: 'stale reading (2001 ms)' },
      });
      await expect(gateway.getStatus('scale-3kg')).resolves.toMatchObject({ online: false });
    });

    it('recovery: online again with the current simulated weight intact', async () => {
      await post('/_sim/scales/scale-3kg/set-weight', { weightMg: 94000 });
      await fault('scale-3kg', { offline: true, stale: true });
      clock.advance(10000);
      await fault('scale-3kg', { offline: false, stale: false });

      await expect(gateway.getStatus('scale-3kg')).resolves.toMatchObject({ online: true });
      await expect(gateway.readWeight('scale-3kg')).resolves.toMatchObject({ weightMg: 94000 });
    });

    it('stale recovery: a fresh reading counts as online at once', async () => {
      await post('/_sim/scales/scale-3kg/set-weight', { weightMg: 94000 });
      await fault('scale-3kg', { stale: true });
      clock.advance(60_000);
      await expect(gateway.getStatus('scale-3kg')).resolves.toMatchObject({ online: false });

      await fault('scale-3kg', { stale: false });
      await expect(gateway.getStatus('scale-3kg')).resolves.toMatchObject({ online: true });
      await expect(gateway.readWeight('scale-3kg')).resolves.toMatchObject({ weightMg: 94000 });
    });

    it('flapping: every change is reflected on the next read', async () => {
      for (const offline of [true, false, true, false]) {
        await fault('scale-3kg', { offline });
        await expect(gateway.getStatus('scale-3kg')).resolves.toMatchObject({ online: !offline });
      }
    });
  });
});
