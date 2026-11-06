import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { readScenario } from '../src/modules/dummy-orgatex/infrastructure/scenario-loader';
import { createTestApp } from './test-app';
import { seedTestDatabase } from './test-db';

describe('Dummy OrgaTEX read API (story 001-serve-batches-and-recipes)', () => {
  let app: INestApplication<App>;
  const scenario = readScenario();
  const seedBatch = (id: string) => {
    const batch = scenario.orgatex.batches.find((b) => b.batchId === id);
    if (!batch) throw new Error(`seed has no ${id}`);
    return batch;
  };

  beforeAll(async () => {
    await seedTestDatabase();
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/batches (AC1)', () => {
    it('returns { items } with the four seeded STN-01 batches in queue order', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches').expect(200);

      expect(Object.keys(res.body)).toEqual(['items']);
      expect(res.body.items.map((b: { batchId: string }) => b.batchId)).toEqual([
        'B-24187',
        'B-24188',
        'B-24190',
        'B-24191',
      ]);
    });

    it('carries the order, machine, fabric, shade, component count and D-04 status of each batch', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches').expect(200);

      expect(res.body.items).toEqual([
        expect.objectContaining({
          batchId: 'B-24187',
          orderNo: 'SO-9931',
          machine: 'JET-04',
          fabric: '100% CTN knit · 480 kg',
          shade: 'Teal 4C',
          componentCount: 5,
          status: 'RELEASED',
        }),
        expect.objectContaining({
          batchId: 'B-24188',
          orderNo: 'SO-9931',
          machine: 'JET-07',
          fabric: '100% CTN knit · 520 kg',
          shade: 'Teal 4C',
          componentCount: 5,
          status: 'RELEASED',
        }),
        expect.objectContaining({
          batchId: 'B-24190',
          orderNo: 'SO-9944',
          machine: 'JET-02',
          fabric: 'CVC fleece · 310 kg',
          shade: 'Navy 12',
          componentCount: 7,
          status: 'QUEUED',
          releasedAt: null,
        }),
        expect.objectContaining({
          batchId: 'B-24191',
          orderNo: 'SO-9947',
          machine: 'WINCH-01',
          fabric: 'Viscose jersey · 190 kg',
          shade: 'Rose 08',
          componentCount: 4,
          status: 'QUEUED',
          releasedAt: null,
        }),
      ]);
    });

    it('accepts an explicit stationId and returns an empty queue for another station', async () => {
      const own = await request(app.getHttpServer())
        .get('/api/batches?stationId=STN-01')
        .expect(200);
      expect(own.body.items).toHaveLength(4);

      const other = await request(app.getHttpServer())
        .get('/api/batches?stationId=STN-99')
        .expect(200);
      expect(other.body).toEqual({ items: [] });
    });

    it('rejects an invalid stationId with 400 VALIDATION_FAILED', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/batches?stationId=a%20b')
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('rejects unknown query parameters with 400 VALIDATION_FAILED', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches?foo=1').expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('GET /api/batches/:batchId (AC2)', () => {
    it('returns the B-24187 header exactly as seeded', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches/B-24187').expect(200);
      const seed = seedBatch('B-24187');

      expect(res.body).toEqual({
        batchId: 'B-24187',
        orderNo: 'SO-9931',
        machine: 'JET-04',
        fabric: '100% CTN knit · 480 kg',
        fabricWeightMg: 480000000,
        shade: 'Teal 4C',
        componentCount: 5,
        status: 'RELEASED',
        stationId: 'STN-01',
        releasedAt: seed.releasedAt,
      });
    });
  });

  describe('GET /api/batches/:batchId/recipe (AC3)', () => {
    it('returns the 5 scenario components in sequence 1-5, equal to the seed file', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches/B-24187/recipe').expect(200);

      expect(res.body.batchId).toBe('B-24187');
      expect(res.body.shade).toBe('Teal 4C');
      expect(res.body.items.map((c: { seq: number }) => c.seq)).toEqual([1, 2, 3, 4, 5]);
      expect(res.body.items).toEqual(seedBatch('B-24187').recipe);
    });

    it('serves seq 3 as DYE-4471 · 94000 mg · ±500 mg · g · lot 2026-0387', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches/B-24187/recipe').expect(200);

      expect(res.body.items[2]).toEqual({
        seq: 3,
        dyestuffCode: 'DYE-4471',
        name: 'Remazol Yellow RGB',
        colour: '#d9a520',
        targetMg: 94000,
        toleranceMg: 500,
        uom: 'g',
        lotNo: '2026-0387',
      });
    });

    it('serves Blue RSPL as DYE-1180 (D-11) and every quantity as integer milligrams (NFR-6)', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches/B-24187/recipe').expect(200);

      expect(res.body.items[0].dyestuffCode).toBe('DYE-1180');
      for (const c of res.body.items as { targetMg: number; toleranceMg: number }[]) {
        expect(Number.isInteger(c.targetMg)).toBe(true);
        expect(Number.isInteger(c.toleranceMg)).toBe(true);
      }
    });
  });

  describe('unknown ids (AC4)', () => {
    it.each(['/api/batches/B-00000', '/api/batches/B-00000/recipe'])(
      'GET %s → 404 BATCH_NOT_FOUND in the standard error format',
      async (path) => {
        const res = await request(app.getHttpServer()).get(path).expect(404);
        expect(res.body).toEqual({
          error: {
            code: 'BATCH_NOT_FOUND',
            message: 'Batch B-00000 not found',
            details: { batchId: 'B-00000' },
          },
        });
      },
    );

    it('treats ids as exact: b-24187 (lower case) → 404', async () => {
      const res = await request(app.getHttpServer()).get('/api/batches/b-24187').expect(404);
      expect(res.body.error.code).toBe('BATCH_NOT_FOUND');
    });

    it('returns 404 NOT_FOUND in the standard format for an unknown route', async () => {
      const res = await request(app.getHttpServer()).get('/api/nope').expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('seed is the only source of data (AC5)', () => {
    afterAll(async () => {
      await seedTestDatabase(); // restore the full scenario
    });

    it('a batch removed from the seed JSON disappears everywhere after reload', async () => {
      const full = readScenario();
      await seedTestDatabase({
        ...full,
        orgatex: { batches: full.orgatex.batches.filter((b) => b.batchId !== 'B-24191') },
      });

      const list = await request(app.getHttpServer()).get('/api/batches').expect(200);
      expect(list.body.items).toHaveLength(3);
      expect(list.body.items.map((b: { batchId: string }) => b.batchId)).not.toContain('B-24191');
      await request(app.getHttpServer()).get('/api/batches/B-24191').expect(404);
      await request(app.getHttpServer()).get('/api/batches/B-24191/recipe').expect(404);
    });
  });

  describe('Swagger contract', () => {
    it('documents the three Dummy OrgaTEX endpoints at /api/docs-json', async () => {
      const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
      expect(Object.keys(res.body.paths)).toEqual(
        expect.arrayContaining([
          '/api/batches',
          '/api/batches/{batchId}',
          '/api/batches/{batchId}/recipe',
        ]),
      );
    });
  });
});
