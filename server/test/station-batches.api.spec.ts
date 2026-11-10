import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { readScenario } from '../src/shared/training-scenario/training-scenario';
import { createServedTestApp } from './test-app';
import { seedContainerMaster } from './test-db';

/** The requirements' scenario table for B-24187 (story 003 AC1-AC3). */
const B24187_RECIPE = [
  [1, 'DYE-1180', 'Remazol Brill. Blue RSPL', 1240000, 6000, 'g', '2026-0341', 'C-09', 214000],
  [2, 'DYE-2204', 'Remazol Red RB', 386000, 2000, 'g', '2026-0298', 'C-11', 214000],
  [3, 'DYE-4471', 'Remazol Yellow RGB', 94000, 500, 'g', '2026-0387', 'C-12', 214000],
  [4, 'AUX-0101', 'Sodium Sulphate', 24000000, 120000, 'kg', '2026-0112', 'D-03', 1850000],
  [5, 'AUX-0107', 'Soda Ash', 9600000, 48000, 'kg', '2026-0155', 'D-05', 1850000],
];

interface Line {
  seq: number;
  dyestuffCode: string;
  name: string;
  targetMg: number;
  toleranceMg: number;
  uom: string;
  lotNo: string;
  containerId: string | null;
  tareMg: number | null;
  flags: string[];
}

const rows = (items: Line[]) =>
  items.map((l) => [
    l.seq,
    l.dyestuffCode,
    l.name,
    l.targetMg,
    l.toleranceMg,
    l.uom,
    l.lotNo,
    l.containerId,
    l.tareMg,
  ]);

describe('Station batch API through the real Dummy OrgaTEX (unit 003, WB-19 server side)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const select = (batchId: string) => http().post(`/api/station/batches/${batchId}/select`);
  const queue = async () => (await http().get('/api/station/batches').expect(200)).body;
  const orgatexFault = (unavailable: boolean) =>
    http().post('/api/_sim/orgatex/fault').send({ unavailable }).expect(200);

  beforeAll(async () => {
    ({ app } = (await createServedTestApp()) as { app: INestApplication<App> });
  });
  beforeEach(async () => {
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('queue (story 001)', () => {
    it('returns the 4 seeded batches with the prototype values and flags (AC1, AC2)', async () => {
      const body = await queue();
      expect(body.stationId).toBe('STN-01');
      expect(body.items[0]).toEqual({
        batchId: 'B-24187',
        orderNo: 'SO-9931',
        machine: 'JET-04',
        fabric: '100% CTN knit · 480 kg',
        shade: 'Teal 4C',
        componentCount: 5,
        status: 'RELEASED',
        isSelectable: true,
        isResumable: false,
      });
      expect(
        body.items.map((b: { batchId: string; status: string; isSelectable: boolean }) => [
          b.batchId,
          b.status,
          b.isSelectable,
        ]),
      ).toEqual([
        ['B-24187', 'RELEASED', true],
        ['B-24188', 'RELEASED', true],
        ['B-24190', 'QUEUED', false],
        ['B-24191', 'QUEUED', false],
      ]);
    });

    it('includes receivedAt, the time of this fetch (AC3)', async () => {
      const before = Date.now();
      const { receivedAt } = await queue();
      expect(Date.parse(receivedAt)).toBeGreaterThanOrEqual(before - 1000);
      expect(Date.parse(receivedAt)).toBeLessThanOrEqual(Date.now() + 1000);
    });

    it('OrgaTEX down → 503 ORGATEX_UNAVAILABLE, no stale queue (AC4)', async () => {
      await queue();
      await orgatexFault(true);
      const res = await http().get('/api/station/batches').expect(503);
      expect(res.body.error.code).toBe('ORGATEX_UNAVAILABLE');
      expect(res.body.items).toBeUndefined();
    });
  });

  describe('selection (story 002)', () => {
    it('B-24187: set WEIGHING; returns the header and the station recipe (AC1)', async () => {
      const res = await select('B-24187').expect(200);
      expect(res.body.isResume).toBe(false);
      expect(res.body.batch).toMatchObject({
        batchId: 'B-24187',
        orderNo: 'SO-9931',
        machine: 'JET-04',
        status: 'WEIGHING',
        isSelectable: false,
        isResumable: true,
      });
      expect(rows(res.body.recipe.items)).toEqual(B24187_RECIPE);
    });

    it('the queue then shows B-24187 WEIGHING (AC5)', async () => {
      await select('B-24187').expect(200);
      expect((await queue()).items[0]).toMatchObject({ status: 'WEIGHING', isResumable: true });
    });

    it('selecting it again is a resume with no change (AC4, quick double selection)', async () => {
      await select('B-24187').expect(200);
      const again = await select('B-24187').expect(200);
      expect(again.body).toMatchObject({ isResume: true, batch: { status: 'WEIGHING' } });
      expect(rows(again.body.recipe.items)).toEqual(B24187_RECIPE);
    });

    it('two selections sent at once both succeed and leave B-24187 WEIGHING (edge case)', async () => {
      const [a, b] = await Promise.all([select('B-24187'), select('B-24187')]);
      expect([a.status, b.status]).toEqual([200, 200]);
      for (const res of [a, b]) expect(res.body.batch.status).toBe('WEIGHING');
      expect((await queue()).items[0]).toMatchObject({ status: 'WEIGHING', isResumable: true });
    });

    it('B-24188 can be selected too; B-24187 is unaffected', async () => {
      const res = await select('B-24188').expect(200);
      expect(res.body.batch).toMatchObject({ batchId: 'B-24188', status: 'WEIGHING' });
      expect((await queue()).items[0]).toMatchObject({ batchId: 'B-24187', status: 'RELEASED' });
    });

    it('B-24190 QUEUED → 409 BATCH_NOT_RELEASED, status unchanged (AC2)', async () => {
      const res = await select('B-24190').expect(409);
      expect(res.body.error).toEqual({
        code: 'BATCH_NOT_RELEASED',
        message: 'Batch not released',
        details: { batchId: 'B-24190', status: 'QUEUED' },
      });
      expect((await queue()).items[2]).toMatchObject({ batchId: 'B-24190', status: 'QUEUED' });
    });

    it('a WEIGHED batch → 409 BATCH_NOT_RELEASED (edge case)', async () => {
      await select('B-24187').expect(200);
      await http()
        .post('/api/batches/B-24187/consumption')
        .set('Idempotency-Key', 'SES-T')
        .send({
          sessionId: 'SES-T',
          operator: 'R. Karim',
          completedAt: '2026-11-10T08:00:00.000Z',
          lines: B24187_RECIPE.map((r) => ({
            seq: r[0],
            dyestuffCode: r[1],
            lotNo: r[6],
            targetMg: r[3],
            actualMg: r[3],
            uom: r[5],
            scaleId: r[5] === 'g' ? 'scale-3kg' : 'scale-32kg',
            result: 'IN_TOLERANCE',
          })),
        })
        .expect(200);
      const res = await select('B-24187').expect(409);
      expect(res.body.error.details).toEqual({ batchId: 'B-24187', status: 'WEIGHED' });
    });

    it('an unknown id (mis-scan) → 404 BATCH_NOT_FOUND (AC3)', async () => {
      const res = await select('B-99999').expect(404);
      expect(res.body.error.code).toBe('BATCH_NOT_FOUND');
    });

    it('OrgaTEX down → 503 and the batch stays RELEASED', async () => {
      await orgatexFault(true);
      expect((await select('B-24187').expect(503)).body.error.code).toBe('ORGATEX_UNAVAILABLE');
      await orgatexFault(false);
      expect((await queue()).items[0].status).toBe('RELEASED');
    });

    it('selection with the recipe answers within 3 s (NFR-2)', async () => {
      const started = performance.now();
      const res = await select('B-24187').expect(200);
      expect(performance.now() - started).toBeLessThan(3000);
      expect(res.body.recipe.items).toHaveLength(5);
    });
  });

  describe('station recipe (story 003)', () => {
    it('B-24187 equals the scenario table: lots, containers and tares; shade and count (AC1-AC3)', async () => {
      const res = await http().get('/api/station/batches/B-24187/recipe').expect(200);
      expect(res.body).toMatchObject({ batchId: 'B-24187', shade: 'Teal 4C', componentCount: 5 });
      expect(rows(res.body.items)).toEqual(B24187_RECIPE);
      expect(res.body.items.every((l: Line) => l.flags.length === 0)).toBe(true);
    });

    it('B-24188 has every line assigned: no CONTAINER_MISSING', async () => {
      const res = await http().get('/api/station/batches/B-24188/recipe').expect(200);
      expect(res.body.items.length).toBe(res.body.componentCount);
      expect(res.body.items.map((l: Line) => [l.seq, l.containerId, l.flags.length])).toEqual(
        res.body.items.map((l: Line) => [l.seq, expect.any(String) as unknown, 0]),
      );
    });

    it('a batch with no container assignments still loads, flagged CONTAINER_MISSING (edge case)', async () => {
      const res = await http().get('/api/station/batches/B-24190/recipe').expect(200);
      expect(res.body.componentCount).toBe(7);
      expect(
        res.body.items.every(
          (l: Line) =>
            l.containerId === null && l.tareMg === null && l.flags[0] === 'CONTAINER_MISSING',
        ),
      ).toBe(true);
    });

    it('a tare changed in the seed shows without a code change (AC4, NFR-15)', async () => {
      const changed = readScenario();
      for (const c of changed.weighingms.containers)
        if (c.containerId === 'C-12') c.tareMg = 230000;
      try {
        await seedContainerMaster(changed);
        const res = await http().get('/api/station/batches/B-24187/recipe').expect(200);
        expect(res.body.items[2]).toMatchObject({ containerId: 'C-12', tareMg: 230000 });
      } finally {
        await seedContainerMaster();
      }
    });

    it('unknown batch → 404; OrgaTEX down → 503', async () => {
      await http().get('/api/station/batches/B-99999/recipe').expect(404);
      await orgatexFault(true);
      await http().get('/api/station/batches/B-24187/recipe').expect(503);
    });

    it('lists the container master', async () => {
      const res = await http().get('/api/station/containers').expect(200);
      expect(res.body.items).toEqual([
        { containerId: 'C-09', tareMg: 214000, scaleClass: 'precision' },
        { containerId: 'C-11', tareMg: 214000, scaleClass: 'precision' },
        { containerId: 'C-12', tareMg: 214000, scaleClass: 'precision' },
        { containerId: 'D-03', tareMg: 1850000, scaleClass: 'floor' },
        { containerId: 'D-05', tareMg: 1850000, scaleClass: 'floor' },
      ]);
    });
  });

  it('no station endpoint edits a recipe; Swagger documents the station API (C-01)', async () => {
    const { body } = await http().get('/api/docs-json').expect(200);
    const paths = body.paths as Record<string, Record<string, { tags?: string[] }>>;
    const station = Object.entries(paths).filter(([p]) => p.startsWith('/api/station/'));
    const batchRoutes = station
      .flatMap(([p, ops]) =>
        Object.entries(ops)
          .filter(([, op]) => op.tags?.includes('Station: batches'))
          .map(([method]) => `${method} ${p}`),
      )
      .sort();
    expect(batchRoutes).toEqual([
      'get /api/station/batches',
      'get /api/station/batches/{batchId}/recipe',
      'get /api/station/containers',
      'post /api/station/batches/{batchId}/select',
    ]);
    // C-01 across the whole station API (later units included): nothing edits or deletes a recipe.
    const writes = station.flatMap(([p, ops]) =>
      Object.keys(ops)
        .filter((m) => ['put', 'patch', 'delete'].includes(m) || (m === 'post' && /recipe/.test(p)))
        .map((m) => `${m} ${p}`),
    );
    expect(writes).toEqual([]);
    await http().put('/api/station/batches/B-24187/recipe').send({}).expect(404);
  });
});
