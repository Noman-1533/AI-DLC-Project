import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp, FakeClock } from './test-app';

describe('Dummy Scanner (story 002/004, DB-3, DB-6)', () => {
  let app: INestApplication<App>;
  const clock = new FakeClock();
  const http = () => request(app.getHttpServer());
  const scan = (body: object) => http().post('/api/_sim/scanner/scan').send(body);
  const fault = (body: object) => http().post('/api/_sim/scanner/fault').send(body);
  const status = async () => (await http().get('/api/scanner/status').expect(200)).body;

  beforeAll(async () => {
    app = await createTestApp({ clock });
  });
  beforeEach(async () => {
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await app.close();
  });

  it('starts online with no scan (AC1)', async () => {
    expect(await status()).toEqual({ online: true, lastScan: null });
  });

  it('a scan is recorded and returned as keyboard-wedge keystrokes: code + Enter (AC2, server side)', async () => {
    const at = new Date(clock.now()).toISOString();
    const res = await scan({ code: 'B-24187' }).expect(201);
    expect(res.body).toEqual({
      code: 'B-24187',
      scannedAt: at,
      delivery: 'keyboard-wedge',
      keystrokes: 'B-24187\n',
    });
    expect(await status()).toEqual({ online: true, lastScan: { code: 'B-24187', scannedAt: at } });
  });

  it('keeps every scan in order for evidence; the status shows the last one', async () => {
    await scan({ code: 'B-24187' }).expect(201);
    clock.advance(1500);
    await scan({ code: 'DYE-4471' }).expect(201);
    const { body } = await http().get('/api/_sim/scanner/scans').expect(200);
    expect(body.items.map((s: { code: string }) => s.code)).toEqual(['B-24187', 'DYE-4471']);
    expect((await status()).lastScan.code).toBe('DYE-4471');
  });

  it.each([
    [{}],
    [{ code: '' }],
    [{ code: 'B 24187' }],
    [{ code: 'B-24187\n' }],
    [{ code: 'B\t24187' }],
    [{ code: 'B-2418\u0007' }],
    [{ code: null }],
    [{ code: 'X'.repeat(65) }],
    [{ code: 24187 }],
    [{ code: 'B-24187', extra: true }],
  ])('scan body %j → 400 VALIDATION_FAILED, nothing recorded (edge case)', async (body) => {
    const res = await scan(body).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect((await http().get('/api/_sim/scanner/scans').expect(200)).body.items).toEqual([]);
  });

  it.each(['X'.repeat(64), '7', 'FÄRBE-Ø12', '4006381333931'])(
    'accepts code %j unchanged (1-64 printable characters)',
    async (code) => {
      const res = await scan({ code }).expect(201);
      expect(res.body).toMatchObject({ code, keystrokes: `${code}\n` });
    },
  );

  describe('fault switch (AC3, AC4)', () => {
    it('offline: status offline; scans refused with 503 SCANNER_UNAVAILABLE and not recorded', async () => {
      expect((await fault({ offline: true }).expect(200)).body).toEqual({ offline: true });
      expect((await status()).online).toBe(false);

      const res = await scan({ code: 'B-24187' }).expect(503);
      expect(res.body.error).toEqual({
        code: 'SCANNER_UNAVAILABLE',
        message: 'Scanner is unavailable',
        details: { reason: 'offline' },
      });
      expect((await http().get('/api/_sim/scanner/scans').expect(200)).body.items).toEqual([]);
    });

    it('restored: online again and scans accepted', async () => {
      await fault({ offline: true }).expect(200);
      await fault({ offline: false }).expect(200);
      expect((await status()).online).toBe(true);
      await scan({ code: 'B-24187' }).expect(201);
    });

    it('the switch can be read back', async () => {
      expect((await http().get('/api/_sim/scanner/fault').expect(200)).body).toEqual({
        offline: false,
      });
      await fault({ offline: true }).expect(200);
      expect((await http().get('/api/_sim/scanner/fault').expect(200)).body).toEqual({
        offline: true,
      });
    });

    it.each([{}, { offline: 'yes' }, { offline: true, extra: 1 }])(
      'fault body %j → 400',
      async (body) => {
        expect((await fault(body).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
      },
    );
  });

  it('the training reset sets the scanner online and clears the scans', async () => {
    await scan({ code: 'B-24187' }).expect(201);
    await fault({ offline: true }).expect(200);
    const res = await http().post('/api/_sim/reset').expect(200);
    expect(res.body).toEqual({ reset: ['orgatex', 'scales', 'scanner', 'printer'] });
    expect(await status()).toEqual({ online: true, lastScan: null });
    expect((await http().get('/api/_sim/scanner/scans').expect(200)).body.items).toEqual([]);
  });

  it('Swagger documents the status and marks the scanner controls training-only', async () => {
    const { body } = await http().get('/api/docs-json').expect(200);
    const paths = body.paths as Record<string, Record<string, { tags?: string[] }>>;
    expect(paths['/api/scanner/status'].get.tags).toEqual(['Dummy Scanner (training)']);
    for (const [path, method] of [
      ['/api/_sim/scanner/scan', 'post'],
      ['/api/_sim/scanner/scans', 'get'],
      ['/api/_sim/scanner/fault', 'get'],
      ['/api/_sim/scanner/fault', 'post'],
    ]) {
      expect(paths[path][method].tags).toEqual(['Training only: simulation controls']);
    }
  });
});
