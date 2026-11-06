import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { TICK_MS } from '../src/modules/dummy-devices/scales/simulated-scale';
import { createTestApp, FakeClock } from './test-app';

type Reading = { scaleId: string; weightMg: number; isStable: boolean; isOverCapacity: boolean };

describe('Dummy Scale API (stories 002/001 read-live-weight-and-tare, 002/002 simulate)', () => {
  let app: INestApplication<App>;
  const clock = new FakeClock();
  const http = () => request(app.getHttpServer());
  const weight = async (scaleId = 'scale-3kg'): Promise<Reading> =>
    (await http().get(`/api/scales/${scaleId}/weight`).expect(200)).body as Reading;
  const sim = (action: string, body: object, scaleId = 'scale-3kg') =>
    http().post(`/api/_sim/scales/${scaleId}/${action}`).send(body);

  /** Moves the fake clock one tick at a time until the scale is stable; returns the readings. */
  async function settle(scaleId = 'scale-3kg'): Promise<number[]> {
    const values: number[] = [];
    for (let i = 0; i < 500; i++) {
      clock.advance(TICK_MS);
      const r = await weight(scaleId);
      values.push(r.weightMg);
      if (r.isStable) return values;
    }
    throw new Error('never settled');
  }

  beforeAll(async () => {
    app = await createTestApp({ clock });
  });
  beforeEach(async () => {
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/scales (001 AC1)', () => {
    it('lists both seeded scales with class, capacity and resolution', async () => {
      const res = await http().get('/api/scales').expect(200);
      expect(res.body).toEqual({
        items: [
          { scaleId: 'scale-3kg', class: 'precision', capacityMg: 3000000, resolutionMg: 100 },
          { scaleId: 'scale-32kg', class: 'floor', capacityMg: 32000000, resolutionMg: 1000 },
        ],
      });
    });
  });

  describe('weight, status and tare (001 AC2, AC3)', () => {
    it('returns { scaleId, weightMg, isStable, isOverCapacity, timestamp } in integer mg', async () => {
      await sim('set-weight', { weightMg: 94200 }).expect(200);
      const res = await http().get('/api/scales/scale-3kg/weight').expect(200);
      expect(res.body).toEqual({
        scaleId: 'scale-3kg',
        weightMg: 94200,
        isStable: true,
        isOverCapacity: false,
        timestamp: new Date(clock.now()).toISOString(),
      });
    });

    it('reports status online with the stability flag', async () => {
      expect((await http().get('/api/scales/scale-3kg/status').expect(200)).body).toEqual({
        scaleId: 'scale-3kg',
        online: true,
        isStable: true,
      });
      await sim('dispense', { landingMg: 94200 }).expect(200);
      clock.advance(TICK_MS);
      expect((await http().get('/api/scales/scale-3kg/status').expect(200)).body.isStable).toBe(
        false,
      );
    });

    it('tares: 200 and the next net reading is 0 mg; later readings are net', async () => {
      await sim('set-weight', { weightMg: 214000 }).expect(200); // container C-12
      const res = await http().post('/api/scales/scale-3kg/tare').expect(200);
      expect(res.body).toMatchObject({ scaleId: 'scale-3kg', weightMg: 0 });
      expect((await weight()).weightMg).toBe(0);

      await sim('dispense', { landingMg: 94200 }).expect(200);
      expect((await settle()).at(-1)).toBe(94200);
    });

    it('reports a negative net weight when the container is lifted after tare (U-09)', async () => {
      await sim('set-weight', { weightMg: 214000 }).expect(200);
      await http().post('/api/scales/scale-3kg/tare').expect(200);
      await sim('remove', { weightMg: 214000 }).expect(200);
      expect((await settle()).at(-1)).toBe(-214000);
    });

    it('keeps the two scales independent (001 AC4)', async () => {
      await sim('set-weight', { weightMg: 94000 }).expect(200);
      await sim('set-weight', { weightMg: 24000000 }, 'scale-32kg').expect(200);
      await http().post('/api/scales/scale-32kg/tare').expect(200);
      expect((await weight('scale-3kg')).weightMg).toBe(94000);
      expect((await weight('scale-32kg')).weightMg).toBe(0);
    });

    it.each([
      ['GET', '/api/scales/scale-99/status'],
      ['GET', '/api/scales/scale-99/weight'],
      ['POST', '/api/scales/scale-99/tare'],
      ['POST', '/api/_sim/scales/scale-99/set-weight'],
    ])('%s %s → 404 SCALE_NOT_FOUND', async (method, path) => {
      const req = method === 'GET' ? http().get(path) : http().post(path).send({ weightMg: 1 });
      const res = await req.expect(404);
      expect(res.body.error).toEqual({
        code: 'SCALE_NOT_FOUND',
        message: 'Scale scale-99 not found',
        details: { scaleId: 'scale-99' },
      });
    });
  });

  describe('simulation controls (002 AC1-AC5)', () => {
    it.each([93400, 93500, 94000, 94500, 94600])(
      'set-weight %i mg reads back exactly (boundary tests)',
      async (mg) => {
        const res = await sim('set-weight', { weightMg: mg }).expect(200);
        expect(res.body).toMatchObject({ weightMg: mg, isStable: true });
        expect(await weight()).toMatchObject({ weightMg: mg, isStable: true });
      },
    );

    it('dispense rises fast, eases in and settles at 94.2 g, stable', async () => {
      const res = await sim('dispense', { landingMg: 94200 }).expect(200);
      expect(res.body).toMatchObject({ weightMg: 0, isStable: false });
      const values = await settle();
      expect(values.at(-1)).toBe(94200);
      for (let i = 1; i < values.length; i++)
        expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
      expect(values[0]).toBeGreaterThan(values.at(-1)! - values.at(-2)!);
    });

    it('overshoot settles at target + 4.8 × tol (96.4 g for Yellow RGB)', async () => {
      await sim('overshoot', { targetMg: 94000, toleranceMg: 500 }).expect(200);
      expect((await settle()).at(-1)).toBe(96400);
    });

    it('remove eases 96.4 g down to 94.4 g', async () => {
      await sim('set-weight', { weightMg: 96400 }).expect(200);
      await sim('remove', { weightMg: 2000 }).expect(200);
      const values = await settle();
      expect(values.length).toBeGreaterThan(1);
      expect(values.at(-1)).toBe(94400);
    });

    it('limits a landing above capacity and flags it', async () => {
      await sim('dispense', { landingMg: 3500000 }).expect(200);
      await settle();
      expect(await weight()).toMatchObject({ weightMg: 3000000, isOverCapacity: true });
    });

    it('does not flag over capacity while the weight is still rising', async () => {
      await sim('dispense', { landingMg: 3500000 }).expect(200);
      clock.advance(TICK_MS);
      expect(await weight()).toMatchObject({ isStable: false, isOverCapacity: false });
    });

    it('rounds an exact weight to 1 g on the 32 kg floor scale', async () => {
      const res = await sim('set-weight', { weightMg: 24000400 }, 'scale-32kg').expect(200);
      expect(res.body.weightMg).toBe(24000000);
    });

    it('accepts a tare while the weight is moving; the net keeps rising from 0', async () => {
      await sim('dispense', { landingMg: 94200 }).expect(200);
      clock.advance(10 * TICK_MS);
      const before = (await weight()).weightMg;
      const tared = await http().post('/api/scales/scale-3kg/tare').expect(200);
      expect(tared.body).toMatchObject({ weightMg: 0, isStable: false });
      expect((await settle()).at(-1)).toBe(94200 - before);
    });

    it.each([
      ['dispense', { landingMg: 94000.5 }],
      ['dispense', { landingMg: -1 }],
      ['overshoot', { targetMg: 94000 }],
      ['overshoot', { targetMg: 94000, toleranceMg: 0 }],
      ['set-weight', {}],
      ['set-weight', { weightMg: '94000' }],
      ['remove', { weightMg: 0 }],
      ['remove', { weightMg: 2000, extra: true }],
    ])('%s with %j → 400 VALIDATION_FAILED', async (action, body) => {
      const res = await sim(action, body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('training reset', () => {
    it('returns every scale to 0 g, no tare, stable', async () => {
      await sim('set-weight', { weightMg: 214000 }).expect(200);
      await http().post('/api/scales/scale-3kg/tare').expect(200);
      await sim('dispense', { landingMg: 24000000 }, 'scale-32kg').expect(200);

      const res = await http().post('/api/_sim/reset').expect(200);

      expect(res.body.reset).toEqual(expect.arrayContaining(['orgatex', 'scales']));
      expect(await weight('scale-3kg')).toMatchObject({ weightMg: 0, isStable: true });
      expect(await weight('scale-32kg')).toMatchObject({ weightMg: 0, isStable: true });
      await sim('set-weight', { weightMg: 1000 }).expect(200);
      expect((await weight()).weightMg).toBe(1000); // tare was cleared
    });
  });

  describe('10 Hz polling budget (001 AC5, NFR-1)', () => {
    it('serves 100 sequential weight reads with p95 well under 100 ms', async () => {
      await sim('dispense', { landingMg: 94200 }).expect(200);
      const durations: number[] = [];
      for (let i = 0; i < 100; i++) {
        clock.advance(100);
        const start = performance.now();
        await http().get('/api/scales/scale-3kg/weight').expect(200);
        durations.push(performance.now() - start);
      }
      durations.sort((a, b) => a - b);
      const p95 = durations[Math.ceil(0.95 * durations.length) - 1];
      expect(p95).toBeLessThan(100);
    });
  });

  describe('Swagger', () => {
    it('documents the scale API and marks the simulation controls training-only', async () => {
      const { body } = await http().get('/api/docs-json').expect(200);
      const paths = body.paths as Record<string, Record<string, { tags?: string[] }>>;
      for (const path of ['/api/scales', '/api/scales/{scaleId}/weight']) {
        expect(paths[path].get.tags).toEqual(['Dummy Scale (training)']);
      }
      expect(paths['/api/scales/{scaleId}/tare'].post).toBeDefined();
      for (const action of ['dispense', 'overshoot', 'set-weight', 'remove']) {
        expect(paths[`/api/_sim/scales/{scaleId}/${action}`].post.tags).toEqual([
          'Training only: simulation controls',
        ]);
      }
    });
  });
});
