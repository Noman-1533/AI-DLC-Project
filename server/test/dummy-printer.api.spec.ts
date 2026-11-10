import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp, FakeClock } from './test-app';

/** A print-ready ticket like the one bolt 015 will compose (plan decision 1). */
const TICKET = {
  batchId: 'B-24187',
  header: 'FCI DYEING — WEIGHING TICKET',
  lines: ['Batch    B-24187', 'Order    SO-9931', '', 'ALL WITHIN TOLERANCE'],
  barcode: { symbology: 'CODE128', data: 'B-24187' },
};

const PREVIEW = [
  'FCI DYEING — WEIGHING TICKET',
  'Batch    B-24187',
  'Order    SO-9931',
  '',
  'ALL WITHIN TOLERANCE',
  '[CODE 128: B-24187]',
  'B-24187',
].join('\n');

describe('Dummy Printer (story 005/002, DB-5, DB-6)', () => {
  let app: INestApplication<App>;
  const clock = new FakeClock();
  const http = () => request(app.getHttpServer());
  const print = (body: object = TICKET) => http().post('/api/tickets').send(body);
  const fault = (body: object) => http().post('/api/_sim/printer/fault').send(body);
  const jobs = async () => (await http().get('/api/_sim/printer/jobs').expect(200)).body.items;
  const status = async () => (await http().get('/api/printer/status').expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp({ clock });
  });
  beforeEach(async () => {
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await app.close();
  });

  it('prints: 201 with ticket id, batch, time and the rendered preview (AC1)', async () => {
    const res = await print().expect(201);
    expect(res.body).toEqual({
      ticketId: 'TKT-000001',
      batchId: 'B-24187',
      receivedAt: new Date(clock.now()).toISOString(),
      content: PREVIEW,
    });
  });

  it('stores the job with the ticket as received, for evidence', async () => {
    const { body } = await print().expect(201);
    expect(await jobs()).toEqual([{ ...body, ticket: TICKET }]);
  });

  it('printing twice makes two jobs with two ticket ids (story edge case)', async () => {
    await print().expect(201);
    clock.advance(1000);
    const second = await print().expect(201);
    expect(second.body.ticketId).toBe('TKT-000002');
    expect((await jobs()).map((j: { ticketId: string }) => j.ticketId)).toEqual([
      'TKT-000001',
      'TKT-000002',
    ]);
  });

  it('reports online (AC4)', async () => {
    expect(await status()).toEqual({ online: true });
  });

  describe('fault switch (AC2, AC3)', () => {
    it('unavailable: 503 PRINTER_UNAVAILABLE, nothing stored, status offline', async () => {
      expect((await fault({ unavailable: true }).expect(200)).body).toEqual({ unavailable: true });
      const res = await print().expect(503);
      expect(res.body.error).toMatchObject({
        code: 'PRINTER_UNAVAILABLE',
        details: { reason: 'unavailable' },
      });
      expect(await jobs()).toEqual([]);
      expect(await status()).toEqual({ online: false });
    });

    it('restored: Retry prints (201) and status is online', async () => {
      await fault({ unavailable: true }).expect(200);
      await print().expect(503);
      await fault({ unavailable: false }).expect(200);
      expect((await print().expect(201)).body.ticketId).toBe('TKT-000001');
      expect(await status()).toEqual({ online: true });
    });

    it('the switch can be read back', async () => {
      await fault({ unavailable: true }).expect(200);
      expect((await http().get('/api/_sim/printer/fault').expect(200)).body).toEqual({
        unavailable: true,
      });
    });

    it('a printer fault leaves OrgaTEX untouched: batch status and postings (D-13)', async () => {
      await fault({ unavailable: true }).expect(200);
      await print().expect(503);
      await fault({ unavailable: false }).expect(200);
      await print().expect(201);
      expect((await http().get('/api/batches/B-24187').expect(200)).body.status).toBe('RELEASED');
      const postings = await http().get('/api/_sim/orgatex/postings?batchId=B-24187').expect(200);
      expect(postings.body.items).toEqual([]);
    });

    it.each([{}, { unavailable: 'yes' }, { unavailable: true, extra: 1 }])(
      'fault body %j → 400 VALIDATION_FAILED',
      async (body) => {
        expect((await fault(body).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
      },
    );
  });

  it.each([
    ['missing batchId', { ...TICKET, batchId: undefined }],
    ['empty batchId', { ...TICKET, batchId: '' }],
    ['65-character batchId', { ...TICKET, batchId: 'B'.repeat(65) }],
    ['missing header', { ...TICKET, header: undefined }],
    ['81-character header', { ...TICKET, header: 'H'.repeat(81) }],
    ['header with a line break', { ...TICKET, header: 'FCI\nDYEING' }],
    ['no lines', { ...TICKET, lines: [] }],
    ['101 lines', { ...TICKET, lines: Array.from({ length: 101 }, () => 'x') }],
    ['an 81-character line', { ...TICKET, lines: ['L'.repeat(81)] }],
    ['a line with a tab', { ...TICKET, lines: ['Batch\tB-24187'] }],
    ['a non-string line', { ...TICKET, lines: [42] }],
    ['lines not a list', { ...TICKET, lines: 'Batch B-24187' }],
    ['missing barcode', { ...TICKET, barcode: undefined }],
    ['null barcode', { ...TICKET, barcode: null }],
    ['barcode as text', { ...TICKET, barcode: 'B-24187' }],
    ['wrong symbology', { ...TICKET, barcode: { symbology: 'QR', data: 'B-24187' } }],
    ['empty barcode data', { ...TICKET, barcode: { symbology: 'CODE128', data: '' } }],
    ['non-ASCII barcode data', { ...TICKET, barcode: { symbology: 'CODE128', data: 'FÄRBE' } }],
    [
      'an extra barcode field',
      { ...TICKET, barcode: { symbology: 'CODE128', data: 'B-24187', x: 1 } },
    ],
    ['an extra field', { ...TICKET, copies: 2 }],
  ])('%s → 400 VALIDATION_FAILED, nothing stored', async (_label, body) => {
    const res = await print(body).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(await jobs()).toEqual([]);
  });

  it('accepts the limits: 100 lines of 80 characters, blank lines, a 64-character barcode', async () => {
    const lines = Array.from({ length: 100 }, (_, i) => (i % 2 ? '' : 'L'.repeat(80)));
    const barcode = { symbology: 'CODE128', data: '~'.repeat(64) };
    const res = await print({ ...TICKET, lines, barcode }).expect(201);
    expect(res.body.content.split('\n')).toHaveLength(1 + 100 + 2);
  });

  it('accepts an 80-character header and a 64-character batch id', async () => {
    const res = await print({ ...TICKET, header: 'H'.repeat(80), batchId: 'B'.repeat(64) });
    expect(res.status).toBe(201);
    expect(res.body.batchId).toBe('B'.repeat(64));
  });

  it('prints sent at the same moment each get their own ticket id', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => print().expect(201)));
    const ids = results.map((r) => r.body.ticketId as string).sort();
    expect(ids).toEqual(['TKT-000001', 'TKT-000002', 'TKT-000003', 'TKT-000004', 'TKT-000005']);
    expect(await jobs()).toHaveLength(5);
  });

  it('the training reset sets the printer online, clears the jobs and restarts the ticket ids', async () => {
    await print().expect(201);
    await fault({ unavailable: true }).expect(200);
    const res = await http().post('/api/_sim/reset').expect(200);
    expect(res.body).toEqual({ reset: ['orgatex', 'scales', 'scanner', 'printer'] });
    expect(await status()).toEqual({ online: true });
    expect(await jobs()).toEqual([]);
    expect((await print().expect(201)).body.ticketId).toBe('TKT-000001');
  });

  it('Swagger documents the printer API and marks the printer controls training-only', async () => {
    const { body } = await http().get('/api/docs-json').expect(200);
    const paths = body.paths as Record<
      string,
      Record<string, { tags?: string[]; responses?: object }>
    >;
    expect(paths['/api/tickets'].post.tags).toEqual(['Dummy Printer (training)']);
    expect(Object.keys(paths['/api/tickets'].post.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '503']),
    );
    expect(paths['/api/printer/status'].get.tags).toEqual(['Dummy Printer (training)']);
    for (const [path, method] of [
      ['/api/_sim/printer/jobs', 'get'],
      ['/api/_sim/printer/fault', 'get'],
      ['/api/_sim/printer/fault', 'post'],
    ]) {
      expect(paths[path][method].tags).toEqual(['Training only: simulation controls']);
    }
  });
});
