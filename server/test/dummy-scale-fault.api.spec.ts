import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { TICK_MS } from '../src/modules/dummy-devices/scales/simulated-scale';
import { createTestApp, FakeClock } from './test-app';

describe('Dummy Scale fault switches (story 002/003, DB-6)', () => {
  let app: INestApplication<App>;
  const clock = new FakeClock();
  const http = () => request(app.getHttpServer());
  const sim = (action: string, body: object, scaleId = 'scale-3kg') =>
    http().post(`/api/_sim/scales/${scaleId}/${action}`).send(body);
  const fault = (body: object, scaleId = 'scale-3kg') => sim('fault', body, scaleId);
  const weight = (scaleId = 'scale-3kg') => http().get(`/api/scales/${scaleId}/weight`);
  const status = (scaleId = 'scale-3kg') => http().get(`/api/scales/${scaleId}/status`);

  beforeAll(async () => {
    app = await createTestApp({ clock });
  });
  beforeEach(async () => {
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('offline (AC1, AC4)', () => {
    it('weight and tare answer 503 SCALE_UNAVAILABLE; status reports offline', async () => {
      const res = await fault({ offline: true }).expect(200);
      expect(res.body).toEqual({ scaleId: 'scale-3kg', offline: true, stale: false });

      const read = await weight().expect(503);
      expect(read.body.error).toEqual({
        code: 'SCALE_UNAVAILABLE',
        message: 'Scale scale-3kg is unavailable',
        details: { scaleId: 'scale-3kg', reason: 'offline' },
      });
      await http().post('/api/scales/scale-3kg/tare').expect(503);
      expect((await status().expect(200)).body).toEqual({
        scaleId: 'scale-3kg',
        online: false,
        isStable: false,
      });
      expect((await http().get('/api/scales').expect(200)).body.items).toHaveLength(2);
    });

    it('leaves scale-32kg unaffected', async () => {
      await fault({ offline: true }).expect(200);
      await sim('set-weight', { weightMg: 24000000 }, 'scale-32kg').expect(200);
      expect((await weight('scale-32kg').expect(200)).body.weightMg).toBe(24000000);
      expect((await status('scale-32kg').expect(200)).body.online).toBe(true);
    });

    it('a tare refused while offline changes nothing', async () => {
      await sim('set-weight', { weightMg: 214000 }).expect(200);
      await fault({ offline: true }).expect(200);
      await http().post('/api/scales/scale-3kg/tare').expect(503);
      await fault({ offline: false }).expect(200);
      expect((await weight().expect(200)).body.weightMg).toBe(214000);
    });
  });

  describe('stale (AC3)', () => {
    it('freezes the reading and its timestamp while the clock and the model move on', async () => {
      await sim('set-weight', { weightMg: 50000 }).expect(200);
      const before = (await weight().expect(200)).body;
      await fault({ stale: true }).expect(200);
      await sim('dispense', { landingMg: 94200 }).expect(200);

      clock.advance(5000);
      expect((await weight().expect(200)).body).toEqual(before);
      expect((await status().expect(200)).body).toMatchObject({ online: true, isStable: true });
    });

    it('a tare while stale reaches the model; the frozen reading stays until restored', async () => {
      await sim('set-weight', { weightMg: 214000 }).expect(200);
      await fault({ stale: true }).expect(200);
      expect((await http().post('/api/scales/scale-3kg/tare').expect(200)).body.weightMg).toBe(
        214000,
      );
      await fault({ stale: false }).expect(200);
      expect((await weight().expect(200)).body.weightMg).toBe(0);
    });

    it('turning stale on twice keeps the first frozen reading', async () => {
      await sim('set-weight', { weightMg: 1000 }).expect(200);
      await fault({ stale: true }).expect(200);
      await sim('set-weight', { weightMg: 2000 }).expect(200);
      await fault({ stale: true }).expect(200);
      expect((await weight().expect(200)).body.weightMg).toBe(1000);
    });

    it('stale off and on again freezes a new, current reading', async () => {
      await sim('set-weight', { weightMg: 1000 }).expect(200);
      await fault({ stale: true }).expect(200);
      await sim('set-weight', { weightMg: 2000 }).expect(200);
      clock.advance(3000);
      await fault({ stale: false }).expect(200);
      await fault({ stale: true }).expect(200);
      const frozen = (await weight().expect(200)).body;
      expect(frozen.weightMg).toBe(2000);
      expect(frozen.timestamp).toBe(new Date(clock.now()).toISOString());
    });

    it('offline wins over stale; clearing only offline serves the frozen reading', async () => {
      await sim('set-weight', { weightMg: 1000 }).expect(200);
      const before = (await weight().expect(200)).body;
      await fault({ offline: true, stale: true }).expect(200);
      await sim('set-weight', { weightMg: 2000 }).expect(200);

      expect((await weight().expect(503)).body.error.code).toBe('SCALE_UNAVAILABLE');
      expect((await status().expect(200)).body.online).toBe(false);

      await fault({ offline: false }).expect(200);
      expect((await weight().expect(200)).body).toEqual(before);
    });
  });

  describe('recovery (AC5) and flapping', () => {
    it('restores the current simulated weight; a dispense kept running during the fault', async () => {
      await fault({ offline: true }).expect(200);
      const during = await sim('dispense', { landingMg: 94200 }).expect(200);
      expect(during.body).toMatchObject({ weightMg: 0, isStable: false });
      clock.advance(500 * TICK_MS);

      await fault({ offline: false }).expect(200);
      expect((await weight().expect(200)).body).toMatchObject({ weightMg: 94200, isStable: true });
      expect((await status().expect(200)).body.online).toBe(true);
    });

    it('reflects each change when the switch flaps', async () => {
      for (const offline of [true, false, true, false, true]) {
        await fault({ offline }).expect(200);
        await weight().expect(offline ? 503 : 200);
      }
    });

    it('the fault can be read back', async () => {
      await fault({ offline: true, stale: true }).expect(200);
      expect((await http().get('/api/_sim/scales/scale-3kg/fault').expect(200)).body).toEqual({
        scaleId: 'scale-3kg',
        offline: true,
        stale: true,
      });
      await fault({ stale: false }).expect(200);
      expect((await http().get('/api/_sim/scales/scale-3kg/fault').expect(200)).body).toEqual({
        scaleId: 'scale-3kg',
        offline: true,
        stale: false,
      });
    });

    it('the training reset clears every scale fault', async () => {
      await fault({ offline: true }).expect(200);
      await fault({ stale: true }, 'scale-32kg').expect(200);
      await http().post('/api/_sim/reset').expect(200);
      for (const scaleId of ['scale-3kg', 'scale-32kg']) {
        expect((await http().get(`/api/_sim/scales/${scaleId}/fault`).expect(200)).body).toEqual({
          scaleId,
          offline: false,
          stale: false,
        });
      }
    });
  });

  describe('validation', () => {
    it.each([{}, { offline: 'yes' }, { stale: 1 }, { offline: true, extra: true }])(
      'fault body %j → 400 VALIDATION_FAILED',
      async (body) => {
        const res = await fault(body).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      },
    );

    it('unknown scale → 404 SCALE_NOT_FOUND on read and set', async () => {
      await http().get('/api/_sim/scales/scale-99/fault').expect(404);
      const res = await fault({ offline: true }, 'scale-99').expect(404);
      expect(res.body.error.code).toBe('SCALE_NOT_FOUND');
    });
  });

  it('Swagger marks the fault switch training-only and documents the 503', async () => {
    const { body } = await http().get('/api/docs-json').expect(200);
    const paths = body.paths as Record<
      string,
      Record<string, { tags?: string[]; responses: Record<string, unknown> }>
    >;
    const faultPath = paths['/api/_sim/scales/{scaleId}/fault'];
    expect(faultPath.get.tags).toEqual(['Training only: simulation controls']);
    expect(faultPath.post.tags).toEqual(['Training only: simulation controls']);
    expect(paths['/api/scales/{scaleId}/weight'].get.responses['503']).toBeDefined();
  });
});
