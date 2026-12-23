import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './test-app';
import { countPostings, seedTestDatabase } from './test-db';

const consumption = {
  sessionId: 'SES-0001',
  operator: 'R. Karim',
  completedAt: '2026-11-05T07:40:00.000Z',
  lines: [
    {
      seq: 1,
      dyestuffCode: 'DYE-1180',
      lotNo: '2026-0341',
      targetMg: 1240000,
      actualMg: 1240500,
      uom: 'g',
      scaleId: 'scale-3kg',
      result: 'IN_TOLERANCE',
    },
  ],
};

/** Every Dummy OrgaTEX endpoint (story 003 AC1: "every endpoint returns 503"). */
const ORGATEX_CALLS: [string, (http: request.Agent) => request.Test][] = [
  ['GET /api/batches', (http) => http.get('/api/batches')],
  ['GET /api/batches/B-24187', (http) => http.get('/api/batches/B-24187')],
  ['GET /api/batches/B-24187/recipe', (http) => http.get('/api/batches/B-24187/recipe')],
  [
    'POST /api/batches/B-24187/status',
    (http) => http.post('/api/batches/B-24187/status').send({ status: 'WEIGHING' }),
  ],
  [
    'POST /api/batches/B-24187/consumption',
    (http) =>
      http
        .post('/api/batches/B-24187/consumption')
        .set('Idempotency-Key', 'SES-0001')
        .send(consumption),
  ],
];

describe('Dummy OrgaTEX training controls (story 003-simulate-orgatex-outage-and-reset)', () => {
  let app: INestApplication<App>;
  let http: request.Agent;
  const setFault = (unavailable: boolean) =>
    http.post('/api/_sim/orgatex/fault').send({ unavailable }).expect(200);

  beforeAll(async () => {
    app = await createTestApp();
    http = request.agent(app.getHttpServer());
  });
  beforeEach(async () => {
    await seedTestDatabase();
    await setFault(false);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('fault switch (AC1, AC2)', () => {
    it('reports the switch state', async () => {
      expect((await http.get('/api/_sim/orgatex/fault').expect(200)).body).toEqual({
        unavailable: false,
        lateResponseMs: 0,
      });
      expect((await setFault(true)).body).toEqual({ unavailable: true, lateResponseMs: 0 });
      expect((await http.get('/api/_sim/orgatex/fault').expect(200)).body).toEqual({
        unavailable: true,
        lateResponseMs: 0,
      });
    });

    it.each(ORGATEX_CALLS)(
      'fault on → %s answers 503 ORGATEX_UNAVAILABLE',
      async (_label, call) => {
        await setFault(true);
        const res = await call(http).expect(503);
        expect(res.body).toEqual({
          error: {
            code: 'ORGATEX_UNAVAILABLE',
            message: 'OrgaTEX is unavailable',
            details: { reason: 'training fault' },
          },
        });
      },
    );

    it('a faulted dummy changes no data', async () => {
      await setFault(true);
      for (const [, call] of ORGATEX_CALLS) await call(http).expect(503);
      await setFault(false);

      expect((await http.get('/api/batches/B-24187').expect(200)).body.status).toBe('RELEASED');
      expect(await countPostings('B-24187')).toEqual({ postings: 0, lines: 0 });
    });

    it('fault off → the endpoints work again with their data intact', async () => {
      await http.post('/api/batches/B-24187/status').send({ status: 'WEIGHING' }).expect(200);
      await setFault(true);
      await http.get('/api/batches').expect(503);
      await setFault(false);

      const res = await http.get('/api/batches').expect(200);
      expect(res.body.items).toHaveLength(4);
      expect(res.body.items[0]).toMatchObject({ batchId: 'B-24187', status: 'WEIGHING' });
      await http.get('/api/batches/B-24187/recipe').expect(200);
    });

    it('the /api/_sim controls keep working while the fault is on', async () => {
      await setFault(true);
      await http.get('/api/_sim/orgatex/postings').expect(200);
      await http.get('/api/_sim/orgatex/fault').expect(200);
    });

    it.each([{}, { unavailable: 'yes' }, { unavailable: true, x: 1 }])(
      'rejects fault body %j with 400 VALIDATION_FAILED',
      async (body) => {
        const res = await http.post('/api/_sim/orgatex/fault').send(body).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      },
    );
  });

  describe('POST /api/_sim/reset (AC3)', () => {
    it('restores the seed: B-24187 RELEASED, no postings, fault cleared', async () => {
      await http
        .post('/api/batches/B-24187/consumption')
        .set('Idempotency-Key', 'SES-0001')
        .send(consumption)
        .expect(200);
      await http.post('/api/batches/B-24188/status').send({ status: 'WEIGHING' }).expect(200);
      await setFault(true);

      const res = await http.post('/api/_sim/reset').expect(200);

      expect(res.body).toEqual({ reset: ['orgatex', 'scales', 'scanner', 'printer'] });
      expect((await http.get('/api/_sim/orgatex/fault').expect(200)).body.unavailable).toBe(false);
      const queue = await http.get('/api/batches').expect(200);
      expect(queue.body.items.map((b: { status: string }) => b.status)).toEqual([
        'RELEASED',
        'RELEASED',
        'QUEUED',
        'QUEUED',
      ]);
      expect(await countPostings('B-24187')).toEqual({ postings: 0, lines: 0 });
      expect((await http.get('/api/_sim/orgatex/postings').expect(200)).body).toEqual({
        items: [],
      });
    });

    it('lets the same key be used again after a reset (fresh scenario)', async () => {
      const post = () =>
        http
          .post('/api/batches/B-24187/consumption')
          .set('Idempotency-Key', 'SES-0001')
          .send(consumption)
          .expect(200);
      const first = await post();
      await http.post('/api/_sim/reset').expect(200);
      const second = await post();
      expect(second.body.postingId).not.toBe(first.body.postingId);
    });
  });

  describe('Swagger', () => {
    it('documents the write endpoints and marks /api/_sim as training-only', async () => {
      const { body } = await http.get('/api/docs-json').expect(200);
      const paths = body.paths as Record<string, Record<string, { tags?: string[] }>>;
      expect(paths['/api/batches/{batchId}/status'].post).toBeDefined();
      expect(paths['/api/batches/{batchId}/consumption'].post).toBeDefined();
      for (const path of [
        '/api/_sim/orgatex/fault',
        '/api/_sim/orgatex/postings',
        '/api/_sim/reset',
      ]) {
        const operations = Object.values(paths[path]);
        expect(operations.length).toBeGreaterThan(0);
        for (const op of operations)
          expect(op.tags).toEqual(['Training only: simulation controls']);
      }
    });
  });
});
