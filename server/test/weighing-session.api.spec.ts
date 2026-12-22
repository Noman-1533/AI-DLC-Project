import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createServedTestApp } from './test-app';
import {
  addTestOperator,
  confirmComponents,
  listAuditEvents,
  resetWeighingSessions,
  setSessionStatus,
} from './test-db';

const START = { batchId: 'B-24187', operatorId: 'OP-01' };

describe('Weighing session API through the real dummies (unit 004, bolt 007; WB-21/22 server side)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const start = (body: object = START) => http().post('/api/station/sessions').send(body);
  const live = (sessionId: string) => http().get(`/api/station/sessions/${sessionId}/live`);
  const setWeight = (scaleId: string, weightMg: number) =>
    http().post(`/api/_sim/scales/${scaleId}/set-weight`).send({ weightMg }).expect(200);
  const queueStatus = async (batchId: string) =>
    (
      (await http().get('/api/station/batches').expect(200)).body.items as {
        batchId: string;
        status: string;
      }[]
    ).find((b) => b.batchId === batchId)?.status;

  const boot = async () => {
    ({ app } = (await createServedTestApp()) as { app: INestApplication<App> });
  };

  beforeAll(boot);
  beforeEach(async () => {
    await resetWeighingSessions();
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists the seeded operators: R. Karim · Shift A, the default (story 001 AC1)', async () => {
    const res = await http().get('/api/station/operators').expect(200);
    expect(res.body.items).toEqual([
      { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A', isDefault: true },
    ]);
  });

  describe('start and resume (story 001)', () => {
    it('B-24187: new session, Blue RSPL ACTIVE, the rest PENDING, scale per line; batch WEIGHING (AC2)', async () => {
      const res = await start().expect(201);
      expect(res.body).toMatchObject({
        batchId: 'B-24187',
        status: 'ACTIVE',
        isResume: false,
        activeSeq: 1,
        batch: { batchId: 'B-24187', orderNo: 'SO-9931', machine: 'JET-04', shade: 'Teal 4C' },
        operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
      });
      expect(res.body.sessionId).toMatch(/^[0-9a-f-]{36}$/);
      expect(Date.parse(res.body.startedAt)).not.toBeNaN();
      expect(
        res.body.components.map(
          (c: { seq: number; name: string; state: string; scale: { scaleId: string } }) => [
            c.seq,
            c.name,
            c.state,
            c.scale.scaleId,
          ],
        ),
      ).toEqual([
        [1, 'Remazol Brill. Blue RSPL', 'ACTIVE', 'scale-3kg'],
        [2, 'Remazol Red RB', 'PENDING', 'scale-3kg'],
        [3, 'Remazol Yellow RGB', 'PENDING', 'scale-3kg'],
        [4, 'Sodium Sulphate', 'PENDING', 'scale-32kg'],
        [5, 'Soda Ash', 'PENDING', 'scale-32kg'],
      ]);
      expect(res.body.components[2]).toMatchObject({
        dyestuffCode: 'DYE-4471',
        lotNo: '2026-0387',
        containerId: 'C-12',
        tareMg: 214000,
        targetMg: 94000,
        toleranceMg: 500,
        minMg: 93500,
        maxMg: 94500,
        scale: { scaleId: 'scale-3kg', label: '3 kg precision', uom: 'g' },
      });
      expect(res.body.components[3].scale).toEqual({
        scaleId: 'scale-32kg',
        label: '32 kg floor',
        uom: 'kg',
      });
      expect(await queueStatus('B-24187')).toBe('WEIGHING');
      expect(await listAuditEvents(res.body.sessionId)).toEqual([
        { type: 'SESSION_STARTED', operatorId: 'OP-01', payload: { activeSeq: 1 } },
      ]);
    });

    it('selecting it again resumes the same session (200) and records SESSION_RESUMED', async () => {
      const first = (await start().expect(201)).body;
      const again = await start().expect(200);
      expect(again.body).toMatchObject({
        sessionId: first.sessionId,
        isResume: true,
        activeSeq: 1,
      });
      expect((await listAuditEvents(first.sessionId)).map((e) => e.type)).toEqual([
        'SESSION_STARTED',
        'SESSION_RESUMED',
      ]);
    });

    it('after 2 confirmed components and a quit, it resumes at seq 3 with seq 1-2 kept (AC3)', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await confirmComponents(sessionId, [1, 2]);
      const res = await start().expect(200);
      expect(res.body.activeSeq).toBe(3);
      expect(res.body.components.map((c: { state: string }) => c.state)).toEqual([
        'CONFIRMED',
        'CONFIRMED',
        'ACTIVE',
        'PENDING',
        'PENDING',
      ]);
    });

    it('after a server restart, the session resumes from the database (AC4, NFR-4)', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await confirmComponents(sessionId, [1, 2]);
      await app.close();
      await boot(); // a new process: nothing kept in memory
      const res = await start().expect(200);
      expect(res.body).toMatchObject({ sessionId, isResume: true, activeSeq: 3 });
    });

    it('a COMPLETE session → 409 BATCH_ALREADY_WEIGHED, nothing changed (AC5)', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await setSessionStatus(sessionId, 'COMPLETE');
      const res = await start().expect(409);
      expect(res.body.error).toEqual({
        code: 'BATCH_ALREADY_WEIGHED',
        message: 'Batch already weighed',
        details: { batchId: 'B-24187', sessionId },
      });
    });

    it('a different operator resumes: allowed; the session takes the new operator; OPERATOR_CHANGE (edge case)', async () => {
      await addTestOperator('OP-T2', 'Test Operator');
      const { sessionId } = (await start().expect(201)).body;
      const res = await start({ batchId: 'B-24187', operatorId: 'OP-T2' }).expect(200);
      expect(res.body.operator).toEqual({
        operatorId: 'OP-T2',
        name: 'Test Operator',
        shift: 'Shift B',
      });
      expect((await listAuditEvents(sessionId)).slice(1)).toEqual([
        {
          type: 'OPERATOR_CHANGE',
          operatorId: 'OP-T2',
          payload: { fromOperatorId: 'OP-01', toOperatorId: 'OP-T2' },
        },
        {
          type: 'SESSION_RESUMED',
          operatorId: 'OP-T2',
          payload: { activeSeq: 1, confirmedSeqs: [] },
        },
      ]);
    });

    it('starting a batch, with selection and recipe, answers within 3 s (NFR-2)', async () => {
      const started = performance.now();
      const res = await start().expect(201);
      expect(performance.now() - started).toBeLessThan(3000);
      expect(res.body.components).toHaveLength(5);
    });

    it('two starts at the same moment → one session; the second is a resume (ADR-002)', async () => {
      const [a, b] = await Promise.all([start(), start()]);
      expect([a.status, b.status].sort()).toEqual([200, 201]);
      expect(a.body.sessionId).toBe(b.body.sessionId);
    });

    it('refusals write nothing: unknown operator 404, unknown batch 404, QUEUED batch 409', async () => {
      const op = await start({ batchId: 'B-24187', operatorId: 'OP-99' }).expect(404);
      expect(op.body.error).toMatchObject({
        code: 'OPERATOR_NOT_FOUND',
        details: { operatorId: 'OP-99' },
      });
      expect((await start({ ...START, batchId: 'B-99999' }).expect(404)).body.error.code).toBe(
        'BATCH_NOT_FOUND',
      );
      const queued = await start({ ...START, batchId: 'B-24190' }).expect(409);
      expect(queued.body.error).toMatchObject({
        code: 'BATCH_NOT_RELEASED',
        details: { batchId: 'B-24190', status: 'QUEUED' },
      });
      expect(await queueStatus('B-24187')).toBe('RELEASED');
      expect((await start().expect(201)).body.isResume).toBe(false); // no session was left behind
    });

    it('OrgaTEX down at start → 503; no session, batch unchanged', async () => {
      await http().post('/api/_sim/orgatex/fault').send({ unavailable: true }).expect(200);
      expect((await start().expect(503)).body.error.code).toBe('ORGATEX_UNAVAILABLE');
      await http().post('/api/_sim/orgatex/fault').send({ unavailable: false }).expect(200);
      expect(await queueStatus('B-24187')).toBe('RELEASED');
      expect((await start().expect(201)).body.isResume).toBe(false);
    });

    it.each([
      [{}, 'batchId'],
      [{ batchId: 'B-24187' }, 'operatorId'],
      [{ batchId: '', operatorId: 'OP-01' }, 'batchId'],
      [{ batchId: 'B'.repeat(65), operatorId: 'OP-01' }, 'batchId'],
      [{ ...START, extra: 1 }, 'extra'],
    ])('a malformed body %j → 400 VALIDATION_FAILED', async (body, field) => {
      const res = await start(body).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(res.body.error.details)).toContain(field);
    });

    it('GET the session: 200; unknown id 404 SESSION_NOT_FOUND; malformed id 400', async () => {
      const { sessionId } = (await start().expect(201)).body;
      const res = await http().get(`/api/station/sessions/${sessionId}`).expect(200);
      expect(res.body).toMatchObject({ sessionId, isResume: false, activeSeq: 1 });
      const missing = '00000000-0000-4000-8000-000000000000';
      expect(
        (await http().get(`/api/station/sessions/${missing}`).expect(404)).body.error.code,
      ).toBe('SESSION_NOT_FOUND');
      await http().get('/api/station/sessions/not-a-uuid').expect(400);
    });
  });

  describe('live evaluation (story 003, WB-22) and scale selection (story 002, WB-21)', () => {
    const atYellow = async () => {
      const { sessionId } = (await start().expect(201)).body;
      await confirmComponents(sessionId, [1, 2]);
      await start().expect(200); // resume: Yellow RGB (seq 3) is now active
      return sessionId as string;
    };

    it.each([
      [93400, 'NEAR', false, 'UNDER_TOLERANCE'],
      [93500, 'OK', true, null],
      [94000, 'OK', true, null],
      [94500, 'OK', true, null],
      [94600, 'OVER', false, 'OVER_TOLERANCE'],
    ])(
      'Yellow RGB on scale-3kg at %i mg → %s, canConfirm %s (Workbook Step 22)',
      async (weightMg, zone, canConfirm, blockedBy) => {
        const sessionId = await atYellow();
        await setWeight('scale-3kg', weightMg);
        const res = await live(sessionId).expect(200);
        expect(res.body).toMatchObject({
          activeSeq: 3,
          scale: { scaleId: 'scale-3kg', label: '3 kg precision', uom: 'g', online: true },
          reading: { weightMg },
          evaluation: { zone, canConfirm, blockedBy, minMg: 93500, maxMg: 94500 },
        });
      },
    );

    it('Yellow RGB at 60.0 g: 34.0 g still to weigh, bar max 125 333 mg, UNDER', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 60000);
      const { body } = await live(sessionId).expect(200);
      expect(body.evaluation).toEqual({
        zone: 'UNDER',
        remainingMg: 34000,
        barMaxMg: 125333,
        fillMg: 60000,
        targetMg: 94000,
        minMg: 93500,
        maxMg: 94500,
        surplusMg: 0,
        canConfirm: false,
        blockedBy: 'UNDER_TOLERANCE',
        surplusPctTenths: 0,
        recoveryActions: [],
        overrideAvailable: true, // 60 g is out of tolerance (D-08: both sides)
      });
      expect(typeof body.reading.stable).toBe('boolean');
    });

    it('progressing to Sodium Sulphate switches the live source to scale-32kg (AC4, WB-21)', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await confirmComponents(sessionId, [1, 2, 3]);
      await start().expect(200);
      await setWeight('scale-32kg', 23880000);
      await setWeight('scale-3kg', 94000); // a reading on the other scale must not be used
      const { body } = await live(sessionId).expect(200);
      expect(body).toMatchObject({
        activeSeq: 4,
        scale: { scaleId: 'scale-32kg', label: '32 kg floor', uom: 'kg', capacityMg: 32000000 },
        reading: { weightMg: 23880000 },
        evaluation: { zone: 'OK', canConfirm: true, minMg: 23880000, maxMg: 24120000 },
      });
      await setWeight('scale-32kg', 24121000);
      expect((await live(sessionId).expect(200)).body.evaluation).toMatchObject({
        zone: 'OVER',
        canConfirm: false,
        surplusMg: 121000,
      });
    });

    it('selected scale offline → 200 with the offline state; no fallback to the other scale (ADR-001)', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await http().post('/api/_sim/scales/scale-3kg/fault').send({ offline: true }).expect(200);
      const { body } = await live(sessionId).expect(200);
      expect(body.scale).toMatchObject({
        scaleId: 'scale-3kg',
        online: false,
        errorCode: 'SCALE_UNAVAILABLE',
      });
      expect(body.reading).toBeNull();
      expect(body.evaluation).toMatchObject({
        zone: null,
        canConfirm: false,
        blockedBy: 'SCALE_OFFLINE',
      });
    });

    it('a session that is not ACTIVE → 409 SESSION_NOT_ACTIVE; unknown → 404', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await setSessionStatus(sessionId, 'COMPLETE');
      const res = await live(sessionId).expect(409);
      expect(res.body.error).toMatchObject({
        code: 'SESSION_NOT_ACTIVE',
        details: { sessionId, status: 'COMPLETE' },
      });
      await live('00000000-0000-4000-8000-000000000000').expect(404);
    });

    it('the live view answers well within the 10 Hz polling budget', async () => {
      const sessionId = await atYellow();
      await live(sessionId).expect(200); // warm
      const started = performance.now();
      for (let i = 0; i < 10; i++) await live(sessionId).expect(200);
      expect((performance.now() - started) / 10).toBeLessThan(100);
    });
  });

  describe('station status (story 013)', () => {
    const status = async () => (await http().get('/api/station/status').expect(200)).body;
    const states = (body: Record<string, { state: string; errorCode: string | null }>) =>
      Object.fromEntries(Object.entries(body).map(([k, v]) => [k, v.errorCode ?? v.state]));

    it('all healthy → all five online, each with checkedAt (AC1)', async () => {
      const body = await status();
      expect(Object.keys(body)).toEqual(['scale3kg', 'scale32kg', 'scanner', 'printer', 'orgatex']);
      for (const entry of Object.values<{ state: string; checkedAt: string }>(body)) {
        expect(entry.state).toBe('online');
        expect(Date.parse(entry.checkedAt)).not.toBeNaN();
      }
    });

    it.each([
      ['scale3kg', '/api/_sim/scales/scale-3kg/fault', { offline: true }, 'SCALE_UNAVAILABLE'],
      ['scale32kg', '/api/_sim/scales/scale-32kg/fault', { offline: true }, 'SCALE_UNAVAILABLE'],
      ['scanner', '/api/_sim/scanner/fault', { offline: true }, 'SCANNER_UNAVAILABLE'],
      ['printer', '/api/_sim/printer/fault', { unavailable: true }, 'PRINTER_UNAVAILABLE'],
      ['orgatex', '/api/_sim/orgatex/fault', { unavailable: true }, 'ORGATEX_UNAVAILABLE'],
    ])(
      'a fault on %s → only that entry offline, with its error code (AC2)',
      async (entry, path, fault, code) => {
        await http().post(path).send(fault).expect(200);
        const body = await status();
        expect(states(body)).toEqual({
          scale3kg: 'online',
          scale32kg: 'online',
          scanner: 'online',
          printer: 'online',
          orgatex: 'online',
          [entry]: code,
        });
        expect(body[entry].state).toBe('offline');
      },
    );

    it('a stale scale is reported offline within the 2 s rule (AC2)', async () => {
      await http().post('/api/_sim/scales/scale-3kg/fault').send({ stale: true }).expect(200);
      await new Promise((r) => setTimeout(r, 2100));
      expect((await status()).scale3kg).toMatchObject({
        state: 'offline',
        errorCode: 'SCALE_UNAVAILABLE',
      });
    });
  });

  it('Swagger documents the weighing station API under its own tag', async () => {
    const { body } = await http().get('/api/docs-json').expect(200);
    const paths = body.paths as Record<string, Record<string, { tags?: string[] }>>;
    const routes = [
      ['/api/station/operators', 'get'],
      ['/api/station/sessions', 'post'],
      ['/api/station/sessions/{sessionId}', 'get'],
      ['/api/station/sessions/{sessionId}/live', 'get'],
      ['/api/station/status', 'get'],
    ];
    for (const [path, method] of routes) {
      expect(paths[path]?.[method]?.tags).toEqual(['Station: weighing']);
    }
  });
});
