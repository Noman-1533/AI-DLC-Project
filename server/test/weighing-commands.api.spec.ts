import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createServedTestApp } from './test-app';
import {
  confirmComponents,
  listAuditEvents,
  listRecords,
  resetWeighingSessions,
  setSessionStatus,
} from './test-db';

const START = { batchId: 'B-24187', operatorId: 'OP-01' };
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

/** Teal 4C targets from the training scenario, with the scale each one is weighed on. */
const TEAL = [
  { seq: 1, scaleId: 'scale-3kg', targetMg: 1_240_000 },
  { seq: 2, scaleId: 'scale-3kg', targetMg: 386_000 },
  { seq: 3, scaleId: 'scale-3kg', targetMg: 94_000 },
  { seq: 4, scaleId: 'scale-32kg', targetMg: 24_000_000 },
  { seq: 5, scaleId: 'scale-32kg', targetMg: 9_600_000 },
];

describe('Component commands through the real dummies (unit 004, bolt 010; WB-23, WB-25)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const start = () => http().post('/api/station/sessions').send(START);
  const cmd = (sessionId: string, seq: number | string, action: string, body?: object) =>
    http().post(`/api/station/sessions/${sessionId}/components/${seq}/${action}`).send(body);
  const setWeight = (scaleId: string, weightMg: number) =>
    http().post(`/api/_sim/scales/${scaleId}/set-weight`).send({ weightMg }).expect(200);
  const fault = (scaleId: string, body: object) =>
    http().post(`/api/_sim/scales/${scaleId}/fault`).send(body).expect(200);
  const types = async (sessionId: string) => (await listAuditEvents(sessionId)).map((e) => e.type);
  /** Waits for the dummy scale's ramp to settle on `netMg` (remove eases the weight down). */
  const settle = async (scaleId: string, netMg: number) => {
    for (let i = 0; i < 100; i++) {
      const { body } = await http().get(`/api/scales/${scaleId}/weight`).expect(200);
      if (body.weightMg === netMg && body.isStable) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`${scaleId} did not settle on ${netMg} mg`);
  };

  /** A new session, with Blue RSPL and Red RB confirmed directly: Yellow RGB (seq 3) is active. */
  const atYellow = async () => {
    const { sessionId } = (await start().expect(201)).body as { sessionId: string };
    await confirmComponents(sessionId, [1, 2]);
    await start().expect(200); // resume at seq 3 (and tare its scale)
    return sessionId;
  };

  beforeAll(async () => {
    ({ app } = (await createServedTestApp()) as { app: INestApplication<App> });
  });
  beforeEach(async () => {
    await resetWeighingSessions();
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('Workbook Step 23: progression through all five components', () => {
    it('Blue RSPL → Red RB → Yellow RGB → Sodium Sulphate → Soda Ash, strictly; then activeSeq null', async () => {
      const started = await start().expect(201);
      const sessionId = started.body.sessionId as string;
      expect(started.body.tare).toEqual({ seq: 1, scaleId: 'scale-3kg', ok: true });
      expect(started.body.components[0]).toMatchObject({
        colour: '#1f4fa8',
        actualMg: null,
        verification: { state: 'UNVERIFIED', scannedCode: null, at: null },
      });

      for (const c of TEAL) {
        expect((await http().get(`/api/station/sessions/${sessionId}/live`)).body.activeSeq).toBe(
          c.seq,
        );
        await setWeight(c.scaleId, c.targetMg);
        const res = await cmd(sessionId, c.seq, 'confirm').expect(201);
        const next = TEAL.find((n) => n.seq === c.seq + 1);
        expect(res.body.session.activeSeq).toBe(next?.seq ?? null);
        expect(res.body.nextTare).toEqual(
          next ? { seq: next.seq, scaleId: next.scaleId, ok: true } : null,
        );
        // Bolt 014 (ADR-006): the last confirmation completes the batch and writes it back.
        expect(res.body.completion?.writeBack.status ?? null).toBe(next ? null : 'CONFIRMED');
        if (next?.scaleId === c.scaleId) {
          // The automatic tare ran with the confirmed material still on the scale. As at the
          // station, the operator takes it off and re-tares with the next empty container (F2).
          await http().post(`/api/_sim/scales/${c.scaleId}/remove`).send({ weightMg: c.targetMg });
          await settle(c.scaleId, -c.targetMg);
          await cmd(sessionId, next.seq, 'retare').expect(200);
        }
      }

      const records = await listRecords(sessionId);
      expect(records.map((r) => [r.seq, r.dyestuffCode, r.actualMg, r.scaleId])).toEqual([
        [1, 'DYE-1180', 1_240_000, 'scale-3kg'],
        [2, 'DYE-2204', 386_000, 'scale-3kg'],
        [3, 'DYE-4471', 94_000, 'scale-3kg'],
        [4, 'AUX-0101', 24_000_000, 'scale-32kg'],
        [5, 'AUX-0107', 9_600_000, 'scale-32kg'],
      ]);
      // The session is COMPLETE now (bolt 014), so the live view has nothing to poll.
      const live = await http().get(`/api/station/sessions/${sessionId}/live`).expect(409);
      expect(live.body.error.code).toBe('SESSION_NOT_ACTIVE');
      const session = await http().get(`/api/station/sessions/${sessionId}`).expect(200);
      expect(session.body).toMatchObject({
        status: 'COMPLETE',
        activeSeq: null,
        writeBack: { status: 'CONFIRMED', attempts: 1 },
      });
      expect(session.body.components.map((c: { actualMg: number }) => c.actualMg)).toEqual(
        TEAL.map((c) => c.targetMg),
      );
      expect((await types(sessionId)).filter((t) => t === 'COMPONENT_CONFIRMED')).toHaveLength(5);
    }, 20_000); // three removals ease down on the dummy scale before each re-tare

    it('a command for a later component is refused: 409 OUT_OF_SEQUENCE, nothing written (story 007 AC2)', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await setWeight('scale-32kg', 24_000_000);
      for (const action of ['confirm', 'retare', 'quit']) {
        const res = await cmd(sessionId, 4, action).expect(409);
        expect(res.body.error).toMatchObject({
          code: 'OUT_OF_SEQUENCE',
          details: { seq: 4, activeSeq: 1 },
        });
      }
      await cmd(sessionId, 4, 'verify', { code: 'AUX-0101' }).expect(409);
      expect(await types(sessionId)).toEqual(['SESSION_STARTED']);
      expect(await listRecords(sessionId)).toEqual([]);
    });
  });

  describe('Workbook Step 25: confirmation (story 006)', () => {
    it('Yellow RGB at 94.2 g → 201 with every record field; the next component is tared', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 94_200);
      const res = await cmd(sessionId, 3, 'confirm').expect(201);

      expect(res.body.record).toEqual({
        recordId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        sessionId,
        batchId: 'B-24187',
        seq: 3,
        dyestuffCode: 'DYE-4471',
        name: 'Remazol Yellow RGB',
        lotNo: '2026-0387',
        containerId: 'C-12',
        tareMg: 214_000,
        scaleId: 'scale-3kg',
        actualMg: 94_200,
        targetMg: 94_000,
        tolMinMg: 93_500,
        tolMaxMg: 94_500,
        result: 'IN_TOLERANCE',
        stable: true,
        operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
        confirmedAt: expect.any(String),
        supervisor: null,
        overrideReason: null,
      });
      expect(res.body.nextTare).toEqual({ seq: 4, scaleId: 'scale-32kg', ok: true });
      expect(res.body.session.activeSeq).toBe(4);
      expect(res.body.session.components[2]).toMatchObject({
        state: 'CONFIRMED',
        actualMg: 94_200,
      });

      const [stored] = await listRecords(sessionId);
      expect(stored).toMatchObject({
        recordId: res.body.record.recordId,
        actualMg: 94_200,
        tolMinMg: 93_500,
        tolMaxMg: 94_500,
        operatorId: 'OP-01',
      });
      expect(stored.confirmedAt.toISOString()).toBe(res.body.record.confirmedAt);
      const events = await listAuditEvents(sessionId);
      expect(events.at(-1)).toEqual({
        type: 'COMPONENT_CONFIRMED',
        operatorId: 'OP-01',
        payload: {
          seq: 3,
          recordId: res.body.record.recordId,
          actualMg: 94_200,
          result: 'IN_TOLERANCE',
          nextActiveSeq: 4,
        },
      });
    });

    it.each([93_500, 94_000, 94_500])(
      '%i mg is within ±0.5 g → 201 (Step 22 through the API)',
      async (mg) => {
        const sessionId = await atYellow();
        await setWeight('scale-3kg', mg);
        const res = await cmd(sessionId, 3, 'confirm').expect(201);
        expect(res.body.record.actualMg).toBe(mg);
      },
    );

    it.each([
      [93_400, 'NEAR'],
      [94_600, 'OVER'],
    ])('%i mg → 422 OUT_OF_TOLERANCE, CONFIRM_BLOCKED logged, no record', async (mg, zone) => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', mg);
      const res = await cmd(sessionId, 3, 'confirm').expect(422);
      expect(res.body.error).toMatchObject({
        code: 'OUT_OF_TOLERANCE',
        details: { seq: 3, weightMg: mg, minMg: 93_500, maxMg: 94_500, zone },
      });
      expect(await listRecords(sessionId)).toEqual([]);
      expect((await listAuditEvents(sessionId)).at(-1)).toMatchObject({
        type: 'CONFIRM_BLOCKED',
        payload: { seq: 3, weightMg: mg, reason: 'OUT_OF_TOLERANCE' },
      });
    });

    it('a reading above the scale capacity → 422 OUT_OF_RANGE (U-09)', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 3_100_000); // held at capacity and flagged over capacity
      const res = await cmd(sessionId, 3, 'confirm').expect(422);
      expect(res.body.error).toMatchObject({
        code: 'OUT_OF_RANGE',
        details: { seq: 3, weightMg: 3_000_000, capacityMg: 3_000_000 },
      });
      expect((await listAuditEvents(sessionId)).at(-1)?.payload).toMatchObject({
        reason: 'OUT_OF_RANGE',
      });
      expect(await listRecords(sessionId)).toEqual([]);
    });

    it('a double tap: one record, the second tap 409 ALREADY_CONFIRMED with the record id', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 94_000);
      const first = await cmd(sessionId, 3, 'confirm').expect(201);
      const second = await cmd(sessionId, 3, 'confirm').expect(409);
      expect(second.body.error).toMatchObject({
        code: 'ALREADY_CONFIRMED',
        details: { seq: 3, recordId: first.body.record.recordId },
      });
      expect(await listRecords(sessionId)).toHaveLength(1);
    });

    it('two confirms at the same time: exactly one 201 and one 409, one record', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 94_000);
      const results = await Promise.all([
        cmd(sessionId, 3, 'confirm'),
        cmd(sessionId, 3, 'confirm'),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await listRecords(sessionId)).toHaveLength(1);
      expect((await types(sessionId)).filter((t) => t === 'COMPONENT_CONFIRMED')).toHaveLength(1);
    });

    it('the scale offline → 503 for confirm and re-tare; nothing logged, no record', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 94_000);
      const before = await types(sessionId);
      await fault('scale-3kg', { offline: true });
      const res = await cmd(sessionId, 3, 'confirm').expect(503);
      expect(res.body.error.code).toBe('SCALE_UNAVAILABLE');
      await cmd(sessionId, 3, 'retare').expect(503);
      expect(await types(sessionId)).toEqual(before);
      expect(await listRecords(sessionId)).toEqual([]);
    });

    it('the next scale offline after the commit: 201 stands, nextTare reports the failure', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 94_000);
      await fault('scale-32kg', { offline: true });
      const res = await cmd(sessionId, 3, 'confirm').expect(201);
      expect(res.body.nextTare).toEqual({
        seq: 4,
        scaleId: 'scale-32kg',
        ok: false,
        errorCode: 'SCALE_UNAVAILABLE',
      });
      expect(await listRecords(sessionId)).toHaveLength(1);
    });
  });

  describe('re-tare (story 004)', () => {
    it('re-tare zeroes the scale and logs RETARE; allowed in overshoot', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 110_000); // OVER
      const res = await cmd(sessionId, 3, 'retare').expect(200);
      expect(res.body).toMatchObject({ seq: 3, scaleId: 'scale-3kg', reading: { weightMg: 0 } });
      const live = await http().get(`/api/station/sessions/${sessionId}/live`).expect(200);
      expect(live.body.reading.weightMg).toBe(0);
      expect((await listAuditEvents(sessionId)).at(-1)).toEqual({
        type: 'RETARE',
        operatorId: 'OP-01',
        payload: { seq: 3, scaleId: 'scale-3kg' },
      });
    });

    it('re-tare of a confirmed component → 409 ALREADY_CONFIRMED (AC3)', async () => {
      const sessionId = await atYellow();
      const res = await cmd(sessionId, 2, 'retare').expect(409);
      expect(res.body.error.code).toBe('ALREADY_CONFIRMED');
    });
  });

  describe('verify scan (story 005)', () => {
    it('a wrong dyestuff → MISMATCH (200); live blocked; confirm 409 IDENTITY_NOT_VERIFIED', async () => {
      const sessionId = await atYellow();
      const res = await cmd(sessionId, 3, 'verify', { code: 'DYE-1180' }).expect(200);
      expect(res.body).toMatchObject({
        outcome: 'MISMATCH',
        scannedCode: 'DYE-1180',
        expectedCode: 'DYE-4471',
        verification: { state: 'MISMATCH', scannedCode: 'DYE-1180' },
      });
      await setWeight('scale-3kg', 94_000);
      const live = await http().get(`/api/station/sessions/${sessionId}/live`).expect(200);
      expect(live.body.verification.state).toBe('MISMATCH');
      expect(live.body.evaluation).toMatchObject({
        zone: 'OK',
        canConfirm: false,
        blockedBy: 'IDENTITY_MISMATCH',
      });
      const confirm = await cmd(sessionId, 3, 'confirm').expect(409);
      expect(confirm.body.error).toMatchObject({
        code: 'IDENTITY_NOT_VERIFIED',
        details: { seq: 3, expectedCode: 'DYE-4471', verification: 'MISMATCH' },
      });
      expect((await listAuditEvents(sessionId)).at(-1)).toMatchObject({
        type: 'SCAN_MISMATCH',
        payload: { seq: 3, scannedCode: 'DYE-1180', expectedCode: 'DYE-4471' },
      });
    });

    it('the right dyestuff after a wrong one → VERIFIED (last scan wins), then confirm 201', async () => {
      const sessionId = await atYellow();
      await cmd(sessionId, 3, 'verify', { code: 'DYE-1180' }).expect(200);
      const res = await cmd(sessionId, 3, 'verify', { code: ' DYE-4471 ' }).expect(200);
      expect(res.body).toMatchObject({ outcome: 'VERIFIED', scannedCode: 'DYE-4471' });
      await setWeight('scale-3kg', 94_000);
      await cmd(sessionId, 3, 'confirm').expect(201);
      expect(await types(sessionId)).toEqual(
        expect.arrayContaining(['SCAN_MISMATCH', 'SCAN_VERIFIED', 'COMPONENT_CONFIRMED']),
      );
    });

    it('a batch id is not a dyestuff code: NOT_A_DYESTUFF_CODE, nothing changes', async () => {
      const sessionId = await atYellow();
      const before = await types(sessionId);
      const res = await cmd(sessionId, 3, 'verify', { code: 'B-24187' }).expect(200);
      expect(res.body).toMatchObject({
        outcome: 'NOT_A_DYESTUFF_CODE',
        verification: { state: 'UNVERIFIED' },
      });
      expect(await types(sessionId)).toEqual(before);
    });

    it.each([{}, { code: '' }, { code: '   ' }, { code: 'X'.repeat(65) }, { code: 'A\tB' }])(
      'refuses a bad body %j with 400 VALIDATION_FAILED',
      async (body) => {
        const sessionId = await atYellow();
        const res = await cmd(sessionId, 3, 'verify', body).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      },
    );
  });

  describe('quit (story 007)', () => {
    it('quit discards the weight, logs ABANDON, resets the scan; reselecting resumes the same seq', async () => {
      const sessionId = await atYellow();
      await cmd(sessionId, 3, 'verify', { code: 'DYE-4471' }).expect(200);
      await setWeight('scale-3kg', 60_000);
      const res = await cmd(sessionId, 3, 'quit').expect(200);
      expect(res.body).toMatchObject({ seq: 3, discardedMg: 60_000 });
      expect(res.body.session.activeSeq).toBe(3);
      expect(res.body.session.components[2]).toMatchObject({
        state: 'ACTIVE',
        verification: { state: 'UNVERIFIED' },
      });
      expect((await listAuditEvents(sessionId)).at(-1)).toEqual({
        type: 'ABANDON',
        operatorId: 'OP-01',
        payload: { seq: 3, discardedMg: 60_000 },
      });

      const queue = await http().get('/api/station/batches').expect(200);
      const batch = (queue.body.items as { batchId: string; status: string }[]).find(
        (b) => b.batchId === 'B-24187',
      );
      expect(batch?.status).toBe('WEIGHING'); // the batch stays WEIGHING (story 007 AC3)
      const records = await listRecords(sessionId);
      expect(records).toEqual([]); // nothing recorded for the quit component

      const resumed = await start().expect(200);
      expect(resumed.body).toMatchObject({ sessionId, isResume: true, activeSeq: 3 });
      expect(resumed.body.tare).toEqual({ seq: 3, scaleId: 'scale-3kg', ok: true });
      const live = await http().get(`/api/station/sessions/${sessionId}/live`).expect(200);
      expect(live.body.reading.weightMg).toBe(0); // tared on resume
    });

    it('quit works with the scale offline: discardedMg null', async () => {
      const sessionId = await atYellow();
      await fault('scale-3kg', { offline: true });
      const res = await cmd(sessionId, 3, 'quit').expect(200);
      expect(res.body.discardedMg).toBeNull();
    });
  });

  describe('addressing and validation', () => {
    it('unknown session → 404 SESSION_NOT_FOUND; unknown seq → 404 COMPONENT_NOT_FOUND', async () => {
      const { sessionId } = (await start().expect(201)).body;
      expect((await cmd(UNKNOWN, 1, 'confirm').expect(404)).body.error.code).toBe(
        'SESSION_NOT_FOUND',
      );
      expect((await cmd(sessionId, 9, 'confirm').expect(404)).body.error).toMatchObject({
        code: 'COMPONENT_NOT_FOUND',
        details: { sessionId, seq: 9 },
      });
    });

    it('a COMPLETE session → 409 SESSION_NOT_ACTIVE', async () => {
      const { sessionId } = (await start().expect(201)).body;
      await setSessionStatus(sessionId, 'COMPLETE');
      expect((await cmd(sessionId, 1, 'retare').expect(409)).body.error.code).toBe(
        'SESSION_NOT_ACTIVE',
      );
    });

    it.each(['0', '-1', 'abc', '1.5'])('seq %s → 400 VALIDATION_FAILED', async (seq) => {
      const { sessionId } = (await start().expect(201)).body;
      expect((await cmd(sessionId, seq, 'confirm').expect(400)).body.error.code).toBe(
        'VALIDATION_FAILED',
      );
    });

    it('a session id that is not a UUID → 400', async () => {
      await cmd('not-a-uuid', 1, 'confirm').expect(400);
    });

    it('confirm takes no weight from the client: a body is ignored, the scale decides (T-05)', async () => {
      const sessionId = await atYellow();
      await setWeight('scale-3kg', 60_000);
      await cmd(sessionId, 3, 'confirm', { weightMg: 94_000, canConfirm: true }).expect(422);
    });
  });
});
