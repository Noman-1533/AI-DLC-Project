import { randomInt } from 'node:crypto';
import { INestApplication, Logger, LoggerService } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createServedTestApp } from './test-app';
import {
  addTestSupervisor,
  confirmComponents,
  listAuditEvents,
  listRecords,
  resetWeighingSessions,
  withTestPrisma,
} from './test-db';

const START = { batchId: 'B-24187', operatorId: 'OP-01' };
/** A test-only supervisor whose PIN is generated per run (nothing secret in this file). */
const SUP = { supervisorId: 'SUP-T1', name: 'Test Supervisor' };
const PIN = String(randomInt(100_000, 999_999));
const WRONG_PIN = String((Number(PIN) + 1) % 1_000_000).padStart(6, '0');

/** Collects every line any Nest logger writes, at every level (the test app is silent otherwise). */
class CapturingLogger implements LoggerService {
  lines: string[] = [];
  private keep = (...parts: unknown[]) =>
    this.lines.push(parts.map((p) => JSON.stringify(p)).join(' '));
  log = this.keep;
  error = this.keep;
  warn = this.keep;
  debug = this.keep;
  verbose = this.keep;
  fatal = this.keep;
}

describe('Overshoot and supervisor override through the real dummies (unit 004, bolt 012; WB-24)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const start = () => http().post('/api/station/sessions').send(START);
  const live = (id: string) => http().get(`/api/station/sessions/${id}/live`).expect(200);
  const path = (id: string, seq: number, action: string) =>
    `/api/station/sessions/${id}/components/${seq}/${action}`;
  const cmd = (id: string, seq: number, action: string, body?: object) =>
    http()
      .post(path(id, seq, action))
      .send(body);
  const override = (id: string, seq: number, body: object) => cmd(id, seq, 'override', body);
  const setWeight = (scaleId: string, weightMg: number) =>
    http().post(`/api/_sim/scales/${scaleId}/set-weight`).send({ weightMg }).expect(200);
  const types = async (id: string) => (await listAuditEvents(id)).map((e) => e.type);
  const count = async (id: string, type: string) =>
    (await types(id)).filter((t) => t === type).length;

  /** Blue RSPL and Red RB confirmed directly: Yellow RGB (94.0 g ± 0.5 g) is active. */
  const atYellow = async () => {
    const { sessionId } = (await start().expect(201)).body as { sessionId: string };
    await confirmComponents(sessionId, [1, 2]);
    await start().expect(200);
    return sessionId;
  };

  beforeAll(async () => {
    ({ app } = (await createServedTestApp()) as { app: INestApplication<App> });
  });
  beforeEach(async () => {
    await resetWeighingSessions();
    await addTestSupervisor(SUP.supervisorId, SUP.name, PIN);
    await http().post('/api/_sim/reset').expect(200);
  });
  afterAll(async () => {
    await resetWeighingSessions();
    await app.close();
  });

  it('lists the supervisors for the dialog: id, name, default; never a PIN or hash', async () => {
    const res = await http().get('/api/station/supervisors').expect(200);
    expect(res.body.items).toEqual(
      expect.arrayContaining([
        { supervisorId: 'SUP-01', name: 'Training Supervisor', isDefault: true },
        { supervisorId: 'SUP-T1', name: 'Test Supervisor', isDefault: false },
      ]),
    );
    expect(JSON.stringify(res.body)).not.toMatch(/pin|hash|scrypt/i);
  });

  describe('Workbook Step 24: overshoot (story 008, ADR-005)', () => {
    it('Yellow RGB at 96.4 g → surplus 2 400 mg (+2.6 %), recovery actions; normal confirm 422', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      const { body } = await live(id);
      expect(body.evaluation).toMatchObject({
        zone: 'OVER',
        surplusMg: 2_400,
        surplusPctTenths: 26,
        canConfirm: false,
        blockedBy: 'OVER_TOLERANCE',
        recoveryActions: ['REMOVE_MATERIAL', 'RETARE', 'QUIT', 'SUPERVISOR_OVERRIDE'],
        overrideAvailable: true,
      });
      const refused = await cmd(id, 3, 'confirm').expect(422);
      expect(refused.body.error.code).toBe('OUT_OF_TOLERANCE');
      expect(await listRecords(id)).toEqual([]);
    });

    it('94.5 g is OK (inclusive band), 94.6 g is over', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 94_500);
      expect((await live(id)).body.evaluation).toMatchObject({ zone: 'OK', surplusMg: 0 });
      await setWeight('scale-3kg', 94_600);
      expect((await live(id)).body.evaluation).toMatchObject({
        zone: 'OVER',
        surplusMg: 600,
        surplusPctTenths: 6,
      });
    });

    it('removing material back into the band → OK, confirmable, no longer flagged (AC3)', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      await live(id);
      await setWeight('scale-3kg', 94_200);
      expect((await live(id)).body.evaluation).toMatchObject({
        zone: 'OK',
        canConfirm: true,
        surplusMg: 0,
        recoveryActions: [],
      });
      await cmd(id, 3, 'confirm').expect(201);
    });

    it('one OVERSHOOT event per episode, however often it is polled; a new episode after leaving OVER (AC6)', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      await Promise.all([live(id), live(id), live(id)]); // several screens at once
      await live(id);
      expect(await count(id, 'OVERSHOOT')).toBe(1);
      const [event] = (await listAuditEvents(id)).filter((e) => e.type === 'OVERSHOOT');
      expect(event.payload).toEqual({
        seq: 3,
        weightMg: 96_400,
        surplusMg: 2_400,
        surplusPctTenths: 26,
      });
      await setWeight('scale-3kg', 94_000);
      await live(id); // episode closes silently
      await setWeight('scale-3kg', 95_000);
      await live(id);
      await live(id);
      expect(await count(id, 'OVERSHOOT')).toBe(2);
    });

    it('re-tare ends the episode: the next OVER is a new one', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      await live(id);
      await cmd(id, 3, 'retare').expect(200);
      await setWeight('scale-3kg', 96_000);
      await live(id);
      expect(await count(id, 'OVERSHOOT')).toBe(2);
    });

    it('no other component target changes during an overshoot or an override (AC5)', async () => {
      const id = await atYellow();
      const before = (await http().get(`/api/station/sessions/${id}`).expect(200)).body.components;
      await setWeight('scale-3kg', 96_400);
      await live(id);
      await override(id, 3, {
        supervisorId: SUP.supervisorId,
        pin: PIN,
        reason: 'Accepted by supervisor',
      }).expect(201);
      const after = (await http().get(`/api/station/sessions/${id}`).expect(200)).body.components;
      expect(after.map((c: { targetMg: number }) => c.targetMg)).toEqual(
        before.map((c: { targetMg: number }) => c.targetMg),
      );
    });
  });

  describe('override request (story 009 AC6)', () => {
    it('in the band → 409 OVERRIDE_NOT_APPLICABLE', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 94_000);
      const res = await cmd(id, 3, 'override-request').expect(409);
      expect(res.body.error).toMatchObject({
        code: 'OVERRIDE_NOT_APPLICABLE',
        details: { seq: 3, weightMg: 94_000, minMg: 93_500, maxMg: 94_500 },
      });
    });

    it('over → requested: the session and live views show it; cancel clears it; a second cancel is a no-op', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      const res = await cmd(id, 3, 'override-request').expect(200);
      expect(res.body).toMatchObject({
        seq: 3,
        weightMg: 96_400,
        overrideRequest: { operatorId: 'OP-01', requestedAt: expect.any(String) },
      });
      const session = (await http().get(`/api/station/sessions/${id}`).expect(200)).body;
      expect(session.components[2].overrideRequest).toMatchObject({ operatorId: 'OP-01' });
      expect((await live(id)).body.overrideRequest).toMatchObject({ operatorId: 'OP-01' });

      await cmd(id, 3, 'override-request/cancel').expect(200, { seq: 3, overrideRequest: null });
      await cmd(id, 3, 'override-request/cancel').expect(200, { seq: 3, overrideRequest: null });
      expect((await live(id)).body.overrideRequest).toBeNull();
      expect(await count(id, 'OVERRIDE_REQUESTED')).toBe(1);
      expect(await count(id, 'OVERRIDE_CANCELLED')).toBe(1);
    });

    it('the request is dropped when the weight comes back into the band', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      await cmd(id, 3, 'override-request').expect(200);
      await setWeight('scale-3kg', 94_200);
      expect((await live(id)).body.overrideRequest).toBeNull();
      const session = (await http().get(`/api/station/sessions/${id}`).expect(200)).body;
      expect(session.components[2].overrideRequest).toBeNull();
    });
  });

  describe('supervisor override (story 009, FR-21, D-08)', () => {
    it('in the band → 409 OVERRIDE_NOT_APPLICABLE, whatever the PIN (AC1)', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 94_000);
      const res = await override(id, 3, {
        supervisorId: SUP.supervisorId,
        pin: PIN,
        reason: 'x',
      }).expect(409);
      expect(res.body.error.code).toBe('OVERRIDE_NOT_APPLICABLE');
      expect(await listRecords(id)).toEqual([]);
    });

    it('wrong PIN → 403, OVERRIDE_REFUSED without the PIN, no record (AC2)', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      const res = await override(id, 3, {
        supervisorId: SUP.supervisorId,
        pin: WRONG_PIN,
        reason: 'Accept',
      }).expect(403);
      expect(res.body.error).toEqual({
        code: 'INVALID_SUPERVISOR_PIN',
        message: 'The supervisor PIN is not valid',
        details: { seq: 3 },
      });
      expect(await listRecords(id)).toEqual([]);
      const refused = (await listAuditEvents(id)).filter((e) => e.type === 'OVERRIDE_REFUSED');
      expect(refused).toEqual([
        {
          type: 'OVERRIDE_REFUSED',
          operatorId: 'OP-01',
          payload: { seq: 3, supervisorId: 'SUP-T1', weightMg: 96_400 },
        },
      ]);
    });

    it('an unknown supervisor is answered like a wrong PIN', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      const res = await override(id, 3, { supervisorId: 'SUP-NOPE', pin: PIN, reason: 'x' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('INVALID_SUPERVISOR_PIN');
      expect(await count(id, 'OVERRIDE_REFUSED')).toBe(1);
    });

    it.each([
      ['an empty reason', { reason: '   ' }],
      ['a missing reason', { reason: undefined }],
      ['a reason over 200 characters', { reason: 'x'.repeat(201) }],
      ['a PIN that is not 4-12 digits', { pin: '12ab' }],
      ['a missing PIN', { pin: undefined }],
    ])('%s → 400 VALIDATION_FAILED, nothing written (AC3)', async (_label, change) => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      const before = await types(id);
      const res = await override(id, 3, {
        supervisorId: SUP.supervisorId,
        pin: PIN,
        reason: 'ok',
        ...change,
      }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(await types(id)).toEqual(before);
    });

    it('right PIN and reason → 201 OVERRIDDEN record, OVERRIDE + COMPONENT_CONFIRMED, progression (AC4)', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 96_400);
      await cmd(id, 3, 'override-request').expect(200);
      const reason = 'Re-dye batch, agreed with the dyer';
      const res = await override(id, 3, {
        supervisorId: SUP.supervisorId,
        pin: PIN,
        reason: `  ${reason} `,
      }).expect(201);

      expect(res.body.record).toMatchObject({
        seq: 3,
        dyestuffCode: 'DYE-4471',
        actualMg: 96_400,
        targetMg: 94_000,
        tolMinMg: 93_500,
        tolMaxMg: 94_500,
        result: 'OVERRIDDEN',
        supervisor: { supervisorId: 'SUP-T1', name: 'Test Supervisor' },
        overrideReason: reason,
        operator: { operatorId: 'OP-01' },
      });
      expect(res.body.session.activeSeq).toBe(4);
      expect(res.body.session.components[2]).toMatchObject({
        state: 'CONFIRMED',
        result: 'OVERRIDDEN',
        actualMg: 96_400,
        overrideRequest: null,
      });
      expect(res.body.nextTare).toEqual({ seq: 4, scaleId: 'scale-32kg', ok: true });

      const [stored] = await listRecords(id);
      expect(stored).toMatchObject({
        result: 'OVERRIDDEN',
        supervisorId: 'SUP-T1',
        overrideReason: reason,
      });
      const events = await listAuditEvents(id);
      expect(events.slice(-2)).toEqual([
        {
          type: 'OVERRIDE',
          operatorId: 'OP-01',
          payload: {
            seq: 3,
            recordId: stored.recordId,
            supervisorId: 'SUP-T1',
            reason,
            actualMg: 96_400,
            surplusMg: 2_400,
          },
        },
        {
          type: 'COMPONENT_CONFIRMED',
          operatorId: 'OP-01',
          payload: {
            seq: 3,
            recordId: stored.recordId,
            actualMg: 96_400,
            result: 'OVERRIDDEN',
            nextActiveSeq: 4,
          },
        },
      ]);
    });

    it('an under-tolerance weight can be overridden too (U-02, ADR-005): 93.4 g', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 93_400);
      const res = await override(id, 3, {
        supervisorId: SUP.supervisorId,
        pin: PIN,
        reason: 'Last of the lot',
      }).expect(201);
      expect(res.body.record).toMatchObject({ actualMg: 93_400, result: 'OVERRIDDEN' });
    });

    it('a wrong dyestuff can never be overridden → 409 IDENTITY_NOT_VERIFIED', async () => {
      const id = await atYellow();
      await cmd(id, 3, 'verify', { code: 'DYE-1180' }).expect(200);
      await setWeight('scale-3kg', 96_400);
      const res = await override(id, 3, {
        supervisorId: SUP.supervisorId,
        pin: PIN,
        reason: 'x',
      }).expect(409);
      expect(res.body.error.code).toBe('IDENTITY_NOT_VERIFIED');
    });

    it('a reading over capacity → 422 OUT_OF_RANGE; scale offline → 503', async () => {
      const id = await atYellow();
      await setWeight('scale-3kg', 3_100_000);
      expect(
        (await override(id, 3, { supervisorId: SUP.supervisorId, pin: PIN, reason: 'x' })).status,
      ).toBe(422);
      await http().post('/api/_sim/scales/scale-3kg/fault').send({ offline: true }).expect(200);
      expect(
        (await override(id, 3, { supervisorId: SUP.supervisorId, pin: PIN, reason: 'x' })).status,
      ).toBe(503);
      expect(await listRecords(id)).toEqual([]);
    });
  });

  describe('the PIN never appears (NFR-13, story 009 AC5)', () => {
    it('not in any log line, response body or audit event, for a wrong and a right PIN', async () => {
      const capture = new CapturingLogger();
      Logger.overrideLogger(capture);
      const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
        jest.spyOn(console, m).mockImplementation(() => undefined),
      );
      const written: string[] = [];
      const out = jest.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
        written.push(String(chunk));
        return true;
      });
      const err = jest.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
        written.push(String(chunk));
        return true;
      });
      try {
        const id = await atYellow();
        await setWeight('scale-3kg', 96_400);
        const bodies = [
          await override(id, 3, {
            supervisorId: SUP.supervisorId,
            pin: WRONG_PIN,
            reason: 'try 1',
          }),
          await override(id, 3, {
            supervisorId: SUP.supervisorId,
            pin: '12ab',
            reason: 'bad format',
          }),
          await override(id, 3, { supervisorId: 'SUP-NOPE', pin: PIN, reason: 'unknown' }),
          await override(id, 3, { supervisorId: SUP.supervisorId, pin: PIN, reason: 'try 2' }),
        ].map((r) => JSON.stringify(r.body));
        expect(bodies[0]).toContain('INVALID_SUPERVISOR_PIN'); // the paths really ran
        expect(bodies[3]).toContain('OVERRIDDEN');
        expect(capture.lines.join('\n')).toContain('Override approved');

        const events = JSON.stringify(await listAuditEvents(id));
        const consoleText = consoleSpies.flatMap((s) => s.mock.calls.map((c) => JSON.stringify(c)));
        for (const secret of [PIN, WRONG_PIN]) {
          for (const text of [...bodies, events, ...capture.lines, ...consoleText, ...written]) {
            expect(text).not.toContain(secret);
          }
        }
        const stored = await withTestPrisma((p) =>
          p.supervisor.findUnique({ where: { supervisorId: 'SUP-T1' } }),
        );
        expect(stored?.pinHash).toMatch(/^scrypt\$/);
        expect(stored?.pinHash).not.toContain(PIN);
      } finally {
        Logger.overrideLogger(false);
        consoleSpies.forEach((s) => s.mockRestore());
        out.mockRestore();
        err.mockRestore();
      }
    });
  });
});
