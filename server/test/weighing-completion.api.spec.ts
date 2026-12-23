import { randomInt } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createServedTestApp } from './test-app';
import {
  addTestSupervisor,
  confirmWithRecords,
  listAuditEvents,
  resetWeighingSessions,
  withTestPrisma,
} from './test-db';

const START = { batchId: 'B-24187', operatorId: 'OP-01' };
/** The prototype's actuals for seq 1-4 (FR-16 AC2); Soda Ash (9.621 kg) is confirmed live. */
const FIRST_FOUR = { 1: 1_241_500, 2: 385_400, 3: 94_200, 4: 23_980_000 };

describe('Batch completion, OrgaTEX write-back and history (unit 004, bolt 014; WB-25, WB-26)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const start = () => http().post('/api/station/sessions').send(START);
  const path = (id: string, action: string) => `/api/station/sessions/${id}/${action}`;
  const fault = (body: object) => http().post('/api/_sim/orgatex/fault').send(body).expect(200);
  const postings = async () =>
    (await http().get('/api/_sim/orgatex/postings?batchId=B-24187').expect(200)).body.items as {
      postingId: string;
      idempotencyKey: string;
      sessionId: string;
      operator: string;
      lines: { seq: number; actualMg: number; result: string; uom: string }[];
    }[];
  const queueStatus = async (batchId: string) =>
    (
      (await http().get('/api/station/batches').expect(200)).body.items as {
        batchId: string;
        status: string;
      }[]
    ).find((b) => b.batchId === batchId)?.status;
  const types = async (id: string) => (await listAuditEvents(id)).map((e) => e.type);

  /** Seq 1-4 confirmed with records; Soda Ash active at 9.621 kg on the 32 kg scale. */
  const atLast = async () => {
    const { sessionId } = (await start().expect(201)).body as { sessionId: string };
    await confirmWithRecords(sessionId, FIRST_FOUR);
    await start().expect(200); // resume at seq 5 (tared)
    await http()
      .post('/api/_sim/scales/scale-32kg/set-weight')
      .send({ weightMg: 9_621_000 })
      .expect(200);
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
    await http().post('/api/_sim/reset');
    await app.close();
  });

  describe('Workbook Step 26: completion and write-back (stories 010, 011)', () => {
    it('the last confirm completes the batch: exactly one posting, CONFIRMED with OrgaTEX time, batch WEIGHED', async () => {
      const id = await atLast();
      const res = await http().post(path(id, 'components/5/confirm')).expect(201);

      const { completion } = res.body;
      expect(completion.summary).toMatchObject({
        componentsWeighed: 5,
        componentCount: 5,
        allWithinTolerance: true,
        totalDispensedMg: 35_322_100, // "35.322 kg" (FR-16 AC2)
        operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
      });
      expect(completion.summary.elapsedMs).toBeGreaterThanOrEqual(0);
      expect(completion.writeBack).toMatchObject({
        status: 'CONFIRMED',
        attempts: 1,
        lastErrorCode: null,
      });
      expect(res.body.session).toMatchObject({ status: 'COMPLETE', activeSeq: null });
      expect(res.body.session.writeBack.status).toBe('CONFIRMED');

      const [posting, ...more] = await postings();
      expect(more).toEqual([]);
      expect(posting).toMatchObject({
        postingId: completion.writeBack.postingId,
        idempotencyKey: completion.writeBack.idempotencyKey,
        sessionId: id,
        operator: 'OP-01',
      });
      expect(posting.lines.map((l) => [l.seq, l.actualMg, l.uom, l.result])).toEqual([
        [1, 1_241_500, 'g', 'IN_TOLERANCE'],
        [2, 385_400, 'g', 'IN_TOLERANCE'],
        [3, 94_200, 'g', 'IN_TOLERANCE'],
        [4, 23_980_000, 'kg', 'IN_TOLERANCE'],
        [5, 9_621_000, 'kg', 'IN_TOLERANCE'],
      ]);
      expect(await queueStatus('B-24187')).toBe('WEIGHED');
      expect((await types(id)).slice(-3)).toEqual([
        'COMPONENT_CONFIRMED',
        'SESSION_COMPLETED',
        'WRITE_BACK',
      ]);
      const wb = (await listAuditEvents(id)).at(-1);
      expect(wb?.payload).toEqual({
        attempt: 1,
        outcome: 'CONFIRMED',
        postingId: posting.postingId,
      });
    });

    it('complete with fewer than 5 confirmed → 409 BATCH_INCOMPLETE, nothing changes; twice → the same summary', async () => {
      const { sessionId: id } = (await start().expect(201)).body;
      await confirmWithRecords(id, FIRST_FOUR);
      const refused = await http().post(path(id, 'complete')).expect(409);
      expect(refused.body.error).toMatchObject({
        code: 'BATCH_INCOMPLETE',
        details: { sessionId: id, confirmed: 4, componentCount: 5 },
      });
      expect((await http().get(path(id, '')).expect(200)).body.status).toBe('ACTIVE');

      await confirmWithRecords(id, { 5: 9_621_000 }); // e.g. confirmed before bolt 014
      const first = await http().post(path(id, 'complete')).expect(200);
      expect(first.body.writeBack.status).toBe('CONFIRMED');
      const second = await http().post(path(id, 'complete')).expect(200);
      expect(second.body).toEqual(first.body);
      expect(await postings()).toHaveLength(1);
      expect((await http().get(path(id, 'summary')).expect(200)).body).toEqual(first.body);
    });

    it('OrgaTEX down → PENDING, logged; Retry while down → still PENDING; restored → CONFIRMED, one posting', async () => {
      const id = await atLast();
      await fault({ unavailable: true });
      const res = await http().post(path(id, 'components/5/confirm')).expect(201);
      expect(res.body.session.status).toBe('COMPLETE'); // complete locally (D-13)
      expect(res.body.completion.writeBack).toMatchObject({
        status: 'PENDING',
        attempts: 1,
        lastErrorCode: 'ORGATEX_UNAVAILABLE',
        postingId: null,
      });
      const key = res.body.completion.writeBack.idempotencyKey as string;

      const again = await http().post(path(id, 'write-back')).expect(200);
      expect(again.body).toMatchObject({ status: 'PENDING', attempts: 2, idempotencyKey: key });

      await fault({ unavailable: false });
      expect(await postings()).toEqual([]);
      const ok = await http().post(path(id, 'write-back')).expect(200);
      expect(ok.body).toMatchObject({
        status: 'CONFIRMED',
        attempts: 3,
        idempotencyKey: key,
        lastErrorCode: null,
      });
      const all = await postings();
      expect(all).toHaveLength(1);
      expect(all[0].idempotencyKey).toBe(key);
      expect(ok.body.confirmedAt).toEqual(expect.any(String));

      // Retry on CONFIRMED: no call, nothing written.
      const noop = await http().post(path(id, 'write-back')).expect(200);
      expect(noop.body).toEqual(ok.body);
      const writeBacks = (await listAuditEvents(id)).filter((e) => e.type === 'WRITE_BACK');
      expect(writeBacks.map((e) => e.payload)).toEqual([
        { attempt: 1, outcome: 'FAILED', errorCode: 'ORGATEX_UNAVAILABLE' },
        { attempt: 2, outcome: 'FAILED', errorCode: 'ORGATEX_UNAVAILABLE' },
        { attempt: 3, outcome: 'CONFIRMED', postingId: all[0].postingId },
      ]);
      expect(await queueStatus('B-24187')).toBe('WEIGHED');
    });

    it('an ambiguous failure (stored, answered too late) → PENDING; Retry → the ORIGINAL receipt, one posting (AC4)', async () => {
      const id = await atLast();
      await fault({ unavailable: false, lateResponseMs: 3000 }); // the gateway gives up after 2 s
      const res = await http().post(path(id, 'components/5/confirm')).expect(201);
      expect(res.body.completion.writeBack).toMatchObject({
        status: 'PENDING',
        lastErrorCode: 'ORGATEX_UNAVAILABLE',
      });
      const stored = await postings();
      expect(stored).toHaveLength(1); // OrgaTEX has it, WeighingMS does not know yet

      await fault({ unavailable: false, lateResponseMs: 0 });
      const ok = await http().post(path(id, 'write-back')).expect(200);
      expect(ok.body).toMatchObject({ status: 'CONFIRMED', postingId: stored[0].postingId });
      expect(await postings()).toHaveLength(1);
    }, 15_000);

    it('two Retries at once: one attempt recorded, one posting, both answers CONFIRMED', async () => {
      const id = await atLast();
      await fault({ unavailable: true });
      await http().post(path(id, 'components/5/confirm')).expect(201);
      await fault({ unavailable: false });
      const [a, b] = await Promise.all([
        http().post(path(id, 'write-back')),
        http().post(path(id, 'write-back')),
      ]);
      expect([a.body.status, b.body.status]).toEqual(['CONFIRMED', 'CONFIRMED']);
      expect(await postings()).toHaveLength(1);
      const confirmed = (await listAuditEvents(id)).filter(
        (e) =>
          e.type === 'WRITE_BACK' && (e.payload as { outcome: string }).outcome === 'CONFIRMED',
      );
      expect(confirmed).toHaveLength(1);
    });

    it('an overridden component → all within tolerance NO; its line is OVERRIDDEN', async () => {
      const id = await atLast();
      await http()
        .post('/api/_sim/scales/scale-32kg/set-weight')
        .send({ weightMg: 9_700_000 })
        .expect(200);
      const pin = String(randomInt(100_000, 999_999)); // generated per run: nothing secret here
      await addTestSupervisor('SUP-C1', 'Completion Test Supervisor', pin);
      const res = await http()
        .post(path(id, 'components/5/override'))
        .send({ supervisorId: 'SUP-C1', pin, reason: 'Accepted' })
        .expect(201);
      expect(res.body.completion.summary.allWithinTolerance).toBe(false);
      const [posting] = await postings();
      expect(posting.lines[4]).toMatchObject({ seq: 5, actualMg: 9_700_000, result: 'OVERRIDDEN' });
    });

    it('Retry or summary on a session that is not complete → 409 SESSION_NOT_COMPLETE; unknown → 404', async () => {
      const { sessionId: id } = (await start().expect(201)).body;
      for (const r of [http().post(path(id, 'write-back')), http().get(path(id, 'summary'))]) {
        const res = await r.expect(409);
        expect(res.body.error.code).toBe('SESSION_NOT_COMPLETE');
      }
      await http().post(path('00000000-0000-4000-8000-000000000000', 'complete')).expect(404);
    });

    it('the session row keeps completion and write-back consistent (CHECK)', async () => {
      const id = await atLast();
      await http().post(path(id, 'components/5/confirm')).expect(201);
      const row = await withTestPrisma((p) =>
        p.weighingSession.findUniqueOrThrow({ where: { sessionId: id } }),
      );
      expect(row).toMatchObject({
        status: 'COMPLETE',
        writeBackStatus: 'CONFIRMED',
        writeBackAttempts: 1,
      });
      expect(row.completedAt).not.toBeNull();
      expect(row.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  describe('history and audit (story 012, Workbook Step 25)', () => {
    it('records by batch: every component with its snapshots, operator, scale, lot, container, tare, time, result', async () => {
      const id = await atLast();
      await http().post(path(id, 'components/5/confirm')).expect(201);
      const res = await http().get('/api/station/batches/B-24187/records').expect(200);
      expect(res.body.items).toHaveLength(5);
      expect(res.body.items[4]).toEqual({
        recordId: expect.any(String),
        sessionId: id,
        batchId: 'B-24187',
        seq: 5,
        dyestuffCode: 'AUX-0107',
        name: 'Soda Ash',
        lotNo: '2026-0155',
        containerId: 'D-05',
        tareMg: 1_850_000,
        scaleId: 'scale-32kg',
        actualMg: 9_621_000,
        targetMg: 9_600_000,
        tolMinMg: 9_552_000,
        tolMaxMg: 9_648_000,
        result: 'IN_TOLERANCE',
        stable: true,
        operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
        supervisor: null,
        overrideReason: null,
        confirmedAt: expect.any(String),
      });
    });

    it('a batch never weighed → { items: [] }', async () => {
      await http().get('/api/station/batches/B-24188/records').expect(200, { items: [] });
    });

    it('the audit trail: every event with operator and time, oldest first; unknown session → 404', async () => {
      const id = await atLast();
      await http().post(path(id, 'components/5/retare')).expect(200);
      await http()
        .post('/api/_sim/scales/scale-32kg/set-weight')
        .send({ weightMg: 9_621_000 })
        .expect(200);
      await http().post(path(id, 'components/5/confirm')).expect(201);
      const res = await http().get(path(id, 'audit')).expect(200);
      const items = res.body.items as { type: string; operatorId: string; at: string }[];
      expect(items.map((e) => e.type)).toEqual(
        expect.arrayContaining([
          'SESSION_STARTED',
          'RETARE',
          'COMPONENT_CONFIRMED',
          'SESSION_COMPLETED',
          'WRITE_BACK',
        ]),
      );
      for (const e of items) {
        expect(e.operatorId).toBe('OP-01');
        expect(Date.parse(e.at)).not.toBeNaN();
      }
      const times = items.map((e) => Date.parse(e.at));
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      // Events of one transaction keep their written order (recorded_order), so the record's
      // COMPONENT_CONFIRMED comes before SESSION_COMPLETED, then WRITE_BACK.
      expect(items.map((e) => e.type).slice(-3)).toEqual([
        'COMPONENT_CONFIRMED',
        'SESSION_COMPLETED',
        'WRITE_BACK',
      ]);
      await http().get(path('00000000-0000-4000-8000-000000000000', 'audit')).expect(404);
    });
  });
});
