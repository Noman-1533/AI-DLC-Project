import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { readScenario } from '../src/modules/dummy-orgatex/infrastructure/scenario-loader';
import { createTestApp } from './test-app';
import { countPostings, seedTestDatabase } from './test-db';

/** A complete B-24187 write-back built from the seed recipe (5 lines, integer mg). */
function b24187Consumption() {
  const batch = readScenario().orgatex.batches.find((b) => b.batchId === 'B-24187');
  if (!batch) throw new Error('seed has no B-24187');
  return {
    sessionId: 'SES-0001',
    operator: 'R. Karim',
    completedAt: '2026-11-05T07:40:00.000Z',
    lines: batch.recipe.map((c) => ({
      seq: c.seq,
      dyestuffCode: c.dyestuffCode,
      lotNo: c.lotNo,
      targetMg: c.targetMg,
      actualMg: c.targetMg + 100,
      uom: c.uom,
      scaleId: c.uom === 'g' ? 'scale-3kg' : 'scale-32kg',
      result: 'IN_TOLERANCE',
    })),
  };
}

describe('Dummy OrgaTEX write side (story 002-accept-consumption-write-back)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const statusOf = async (batchId: string): Promise<string> =>
    (await http().get(`/api/batches/${batchId}`).expect(200)).body.status as string;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await seedTestDatabase();
  });
  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/batches/:batchId/status (AC1, U-06)', () => {
    it('sets a RELEASED batch to WEIGHING, visible in the queue', async () => {
      const res = await http()
        .post('/api/batches/B-24187/status')
        .send({ status: 'WEIGHING' })
        .expect(200);
      expect(res.body).toMatchObject({
        batchId: 'B-24187',
        status: 'WEIGHING',
        orderNo: 'SO-9931',
      });

      const queue = await http().get('/api/batches').expect(200);
      const row = queue.body.items.find((b: { batchId: string }) => b.batchId === 'B-24187');
      expect(row.status).toBe('WEIGHING');
    });

    it('is a no-op on a batch that is already WEIGHING (resume)', async () => {
      await http().post('/api/batches/B-24187/status').send({ status: 'WEIGHING' }).expect(200);
      await http().post('/api/batches/B-24187/status').send({ status: 'WEIGHING' }).expect(200);
      expect(await statusOf('B-24187')).toBe('WEIGHING');
    });

    it('refuses a QUEUED batch with 409 BATCH_NOT_RELEASED and leaves it QUEUED', async () => {
      const res = await http()
        .post('/api/batches/B-24190/status')
        .send({ status: 'WEIGHING' })
        .expect(409);
      expect(res.body.error).toMatchObject({
        code: 'BATCH_NOT_RELEASED',
        message: 'Batch not released',
        details: { batchId: 'B-24190', status: 'QUEUED' },
      });
      expect(await statusOf('B-24190')).toBe('QUEUED');
    });

    it('refuses a WEIGHED batch with 409 BATCH_ALREADY_WEIGHED', async () => {
      await http()
        .post('/api/batches/B-24187/consumption')
        .set('Idempotency-Key', 'SES-0001')
        .send(b24187Consumption())
        .expect(200);
      const res = await http()
        .post('/api/batches/B-24187/status')
        .send({ status: 'WEIGHING' })
        .expect(409);
      expect(res.body.error.code).toBe('BATCH_ALREADY_WEIGHED');
    });

    it.each([{ status: 'WEIGHED' }, { status: 'RELEASED' }, {}, { status: 'WEIGHING', x: 1 }])(
      'rejects body %j with 400 VALIDATION_FAILED',
      async (body) => {
        const res = await http().post('/api/batches/B-24187/status').send(body).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      },
    );

    it('answers 404 BATCH_NOT_FOUND for an unknown batch', async () => {
      const res = await http()
        .post('/api/batches/B-00000/status')
        .send({ status: 'WEIGHING' })
        .expect(404);
      expect(res.body.error.code).toBe('BATCH_NOT_FOUND');
    });
  });

  describe('POST /api/batches/:batchId/consumption (AC2-AC4, NFR-5)', () => {
    const post = (body: object, key?: string, batchId = 'B-24187') => {
      const req = http().post(`/api/batches/${batchId}/consumption`);
      return key === undefined ? req.send(body) : req.set('Idempotency-Key', key).send(body);
    };

    it('stores 5 lines, returns a receipt and marks the batch WEIGHED (AC2)', async () => {
      await http().post('/api/batches/B-24187/status').send({ status: 'WEIGHING' }).expect(200);
      const before = Date.now();

      const res = await post(b24187Consumption(), 'SES-0001').expect(200);

      expect(Object.keys(res.body).sort()).toEqual(['batchId', 'postingId', 'receivedAt']);
      expect(res.body.postingId).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.batchId).toBe('B-24187');
      expect(Date.parse(res.body.receivedAt)).toBeGreaterThanOrEqual(before - 1000);
      expect(await statusOf('B-24187')).toBe('WEIGHED');
      expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 5 });
    });

    it('accepts a RELEASED batch too (status call is best effort, plan decision 4)', async () => {
      await post(b24187Consumption(), 'SES-0001').expect(200);
      expect(await statusOf('B-24187')).toBe('WEIGHED');
    });

    it('returns the identical receipt on replay and stores exactly one posting (AC3)', async () => {
      const first = await post(b24187Consumption(), 'SES-0001').expect(200);
      const replay = await post(b24187Consumption(), 'SES-0001').expect(200);

      expect(replay.body).toEqual(first.body);
      expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 5 });
    });

    it('stores one posting when the same key is sent concurrently', async () => {
      const results = await Promise.all([
        post(b24187Consumption(), 'SES-RACE'),
        post(b24187Consumption(), 'SES-RACE'),
        post(b24187Consumption(), 'SES-RACE'),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(new Set(results.map((r) => r.body.postingId as string)).size).toBe(1);
      expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 5 });
    });

    it('rejects a missing Idempotency-Key with 400 VALIDATION_FAILED and stores nothing (AC4)', async () => {
      const res = await post(b24187Consumption()).expect(400);
      expect(res.body.error).toMatchObject({
        code: 'VALIDATION_FAILED',
        details: { fields: [{ field: 'Idempotency-Key' }] },
      });
      expect(await countPostings('B-24187')).toEqual({ postings: 0, lines: 0 });
      expect(await statusOf('B-24187')).toBe('RELEASED');
    });

    it('answers 409 IDEMPOTENCY_CONFLICT for the same key with a different body; nothing stored', async () => {
      await post(b24187Consumption(), 'SES-0001').expect(200);
      const changed = { ...b24187Consumption(), operator: 'Someone else' };

      const res = await post(changed, 'SES-0001').expect(409);

      expect(res.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
      expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 5 });
    });

    it('answers 409 BATCH_ALREADY_WEIGHED for a new key on a WEIGHED batch', async () => {
      await post(b24187Consumption(), 'SES-0001').expect(200);
      const res = await post(b24187Consumption(), 'SES-0002').expect(409);
      expect(res.body.error.code).toBe('BATCH_ALREADY_WEIGHED');
      expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 5 });
    });

    it('answers 409 BATCH_NOT_RELEASED for a QUEUED batch', async () => {
      const res = await post(b24187Consumption(), 'SES-0001', 'B-24190').expect(409);
      expect(res.body.error.code).toBe('BATCH_NOT_RELEASED');
      expect(await countPostings('B-24190')).toEqual({ postings: 0, lines: 0 });
    });

    it('answers 404 BATCH_NOT_FOUND for an unknown batch', async () => {
      const res = await post(b24187Consumption(), 'SES-0001', 'B-00000').expect(404);
      expect(res.body.error.code).toBe('BATCH_NOT_FOUND');
    });

    const line = b24187Consumption().lines[0];
    it.each([
      ['a fractional quantity', { lines: [{ ...line, actualMg: 94000.5 }] }, 'lines.0.actualMg'],
      ['an unknown result', { lines: [{ ...line, result: 'OK' }] }, 'lines.0.result'],
      ['a duplicate seq', { lines: [line, line] }, 'lines'],
      ['no lines', { lines: [] }, 'lines'],
      ['a non-ISO completedAt', { completedAt: 'yesterday' }, 'completedAt'],
      ['an unknown property', { extra: true }, 'extra'],
      ['an unknown line property', { lines: [{ ...line, note: 'x' }] }, 'lines.0.note'],
    ])('rejects %s with 400 VALIDATION_FAILED naming the field', async (_label, patch, field) => {
      const res = await post({ ...b24187Consumption(), ...patch }, 'SES-0001').expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.details.fields.map((f: { field: string }) => f.field)).toContain(field);
      expect(await countPostings('B-24187')).toEqual({ postings: 0, lines: 0 });
    });
  });

  describe('GET /api/_sim/orgatex/postings (AC5, WB-26 evidence)', () => {
    it('returns the stored posting with its lines', async () => {
      const receipt = await http()
        .post('/api/batches/B-24187/consumption')
        .set('Idempotency-Key', 'SES-0001')
        .send(b24187Consumption())
        .expect(200);

      const res = await http().get('/api/_sim/orgatex/postings?batchId=B-24187').expect(200);

      expect(res.body.items).toHaveLength(1);
      const [posting] = res.body.items;
      expect(posting).toMatchObject({
        postingId: receipt.body.postingId,
        batchId: 'B-24187',
        idempotencyKey: 'SES-0001',
        sessionId: 'SES-0001',
        operator: 'R. Karim',
        completedAt: '2026-11-05T07:40:00.000Z',
        receivedAt: receipt.body.receivedAt,
      });
      expect(posting).not.toHaveProperty('requestHash');
      expect(posting.lines).toEqual(b24187Consumption().lines);
    });

    it('returns { items: [] } when nothing was posted, and filters by batch', async () => {
      await http()
        .post('/api/batches/B-24187/consumption')
        .set('Idempotency-Key', 'SES-0001')
        .send(b24187Consumption())
        .expect(200);
      expect((await http().get('/api/_sim/orgatex/postings').expect(200)).body.items).toHaveLength(
        1,
      );
      expect(
        (await http().get('/api/_sim/orgatex/postings?batchId=B-24188').expect(200)).body,
      ).toEqual({ items: [] });
    });

    it('rejects an invalid batchId filter with 400', async () => {
      await http().get('/api/_sim/orgatex/postings?batchId=not%20valid').expect(400);
    });
  });
});
