import { randomInt } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { formatDateTime } from '../src/modules/tickets/domain/ticket-layout';
import { createServedTestApp } from './test-app';
import {
  addTestSupervisor,
  confirmWithRecords,
  listAuditEvents,
  resetWeighingSessions,
  withTestPrisma,
} from './test-db';

const START = { batchId: 'B-24187', operatorId: 'OP-01' };
/** The prototype's actuals for seq 1-4 (FR-16 AC2); Soda Ash is confirmed live. */
const FIRST_FOUR = { 1: 1_241_500, 2: 385_400, 3: 94_200, 4: 23_980_000 };
const RULE = '-'.repeat(32);

/** The B-24187 ticket of the prototype (story 001 AC1), with the session's completion date. */
const expectedLines = (date: string, last = 'ALL WITHIN TOLERANCE', soda = '9.621') => [
  RULE,
  'BATCH   B-24187',
  'ORDER   SO-9931',
  'MACHINE JET-04',
  'SHADE   Teal 4C',
  `DATE    ${date}`,
  'OPER.   R. Karim',
  RULE,
  'COMPONENT       TGT     ACT',
  'Blue RSPL    1240.0  1241.5 g',
  'Red RB        386.0   385.4 g',
  'Yellow RGB     94.0    94.2 g',
  'Na2SO4       24.000  23.980 kg',
  `Soda Ash      9.600   ${soda} kg`,
  RULE,
  ...last.split('\n'),
];

interface Job {
  ticketId: string;
  batchId: string;
  content: string;
  ticket: { header: string; lines: string[]; barcode: { symbology: string; data: string } };
}

describe('Weighing ticket (unit 005, bolt 015; Workbook Step 27)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());
  const start = () => http().post('/api/station/sessions').send(START);
  const ticket = (id: string) => `/api/station/sessions/${id}/ticket`;
  const print = (id: string) => http().post(`${ticket(id)}/print`);
  const printerFault = (unavailable: boolean) =>
    http().post('/api/_sim/printer/fault').send({ unavailable }).expect(200);
  const jobs = async () =>
    (await http().get('/api/_sim/printer/jobs').expect(200)).body.items as Job[];
  const completedDate = async (id: string) =>
    formatDateTime(
      (
        await withTestPrisma((p) =>
          p.weighingSession.findUniqueOrThrow({ where: { sessionId: id } }),
        )
      ).completedAt!,
    );

  /** Seq 1-4 with records; Soda Ash active on the 32 kg scale at `weightMg`. */
  const atLast = async (weightMg = 9_621_000) => {
    const { sessionId } = (await start().expect(201)).body as { sessionId: string };
    await confirmWithRecords(sessionId, FIRST_FOUR);
    await start().expect(200); // resume at seq 5 (tared)
    await http().post('/api/_sim/scales/scale-32kg/set-weight').send({ weightMg }).expect(200);
    return sessionId;
  };
  /** B-24187 weighed with the prototype's actuals and COMPLETE (write-back CONFIRMED). */
  const completed = async () => {
    const id = await atLast();
    await http().post(`/api/station/sessions/${id}/components/5/confirm`).expect(201);
    return id;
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

  describe('story 001: compose from the stored records', () => {
    it('the B-24187 ticket has every prototype field, the configured header and a Code 128 of the batch id', async () => {
      const id = await completed();
      const res = await http().get(ticket(id)).expect(200);
      expect(res.body).toMatchObject({
        sessionId: id,
        batchId: 'B-24187',
        header: 'FCI DYEING — WEIGHING TICKET',
        lines: expectedLines(await completedDate(id)),
        barcode: { symbology: 'CODE128', data: 'B-24187' },
        printed: { count: 0, lastTicketId: null, lastPrintedAt: null },
      });
      expect(res.body.barcode.svg).toMatch(/^<svg [^>]*viewBox=/);
      expect((res.body.lines as string[]).every((l) => l.length <= 32)).toBe(true);
    });

    it('an ACTIVE session → 409 BATCH_INCOMPLETE, for compose and print; unknown → 404', async () => {
      const { sessionId: id } = (await start().expect(201)).body as { sessionId: string };
      for (const r of [http().get(ticket(id)), print(id)]) {
        const res = await r.expect(409);
        expect(res.body.error).toMatchObject({
          code: 'BATCH_INCOMPLETE',
          details: { confirmed: 0, componentCount: 5 },
        });
      }
      expect(await jobs()).toEqual([]);
      await http().get(ticket('00000000-0000-4000-8000-000000000000')).expect(404);
    });

    it('nothing comes from the client: a body or a query on either route → 400', async () => {
      const id = await completed();
      await http()
        .get(`${ticket(id)}?operator=Someone`)
        .expect(400);
      await print(id)
        .send({ lines: ['FAKE'] })
        .expect(400);
      await http()
        .post(`${ticket(id)}/print?batchId=X`)
        .expect(400);
      expect(await jobs()).toEqual([]);
    });

    it('an overridden component → the override notice lists it with its supervisor', async () => {
      const id = await atLast(9_700_000);
      const pin = String(randomInt(100_000, 999_999)); // generated per run: nothing secret here
      await addTestSupervisor('SUP-T1', 'Ticket Test Supervisor', pin);
      await http()
        .post(`/api/station/sessions/${id}/components/5/override`)
        .send({ supervisorId: 'SUP-T1', pin, reason: 'Accepted' })
        .expect(201);
      const res = await http().get(ticket(id)).expect(200);
      expect(res.body.lines).toEqual(
        expectedLines(
          await completedDate(id),
          'TOLERANCE OVERRIDDEN:\n Soda Ash (SUP-T1)',
          '9.700',
        ),
      );
    });
  });

  describe('story 002 (carried): print through PRINTER_GATEWAY', () => {
    it('print → 201 through the Dummy Printer; the job is the composed ticket; a TICKET event', async () => {
      const id = await completed();
      const res = await print(id).expect(201);
      expect(res.body).toMatchObject({ ticketId: 'TKT-000001', reprint: false });
      expect(res.body.content).toContain('BATCH   B-24187');
      expect(res.body.content).toContain('[CODE 128: B-24187]');
      expect(res.body.ticket.printed).toMatchObject({ count: 1, lastTicketId: 'TKT-000001' });

      const [job, ...more] = await jobs();
      expect(more).toEqual([]);
      expect(job.ticket).toEqual({
        batchId: 'B-24187',
        header: 'FCI DYEING — WEIGHING TICKET',
        lines: expectedLines(await completedDate(id)),
        barcode: { symbology: 'CODE128', data: 'B-24187' },
      });
      const events = (await listAuditEvents(id)).filter((e) => e.type.startsWith('TICKET'));
      expect(events).toEqual([
        {
          type: 'TICKET',
          operatorId: 'OP-01',
          payload: { ticketId: 'TKT-000001', reprint: false },
        },
      ]);
    });

    it('printer fault → 503 PRINTER_UNAVAILABLE; the batch stays complete, the write-back untouched, no event; Retry → 201', async () => {
      const id = await completed();
      const before = await withTestPrisma((p) =>
        p.weighingSession.findUniqueOrThrow({ where: { sessionId: id } }),
      );
      await printerFault(true);
      const res = await print(id).expect(503);
      expect(res.body.error.code).toBe('PRINTER_UNAVAILABLE');

      const after = await withTestPrisma((p) =>
        p.weighingSession.findUniqueOrThrow({ where: { sessionId: id } }),
      );
      expect(after).toEqual(before);
      expect(after.status).toBe('COMPLETE');
      expect((await listAuditEvents(id)).some((e) => e.type.startsWith('TICKET'))).toBe(false);
      const postings = await http().get('/api/_sim/orgatex/postings?batchId=B-24187').expect(200);
      expect(postings.body.items).toHaveLength(1);

      await printerFault(false);
      const retry = await print(id).expect(201);
      expect(retry.body.reprint).toBe(false); // the failed print was not a print (story 003 edge)
      expect(retry.body.ticket.lines[0]).toBe(RULE);
    });
  });

  describe('story 003: reprint', () => {
    it('the second print is marked REPRINT with its time and writes TICKET_REPRINT; the rest is identical', async () => {
      const id = await completed();
      const first = await print(id).expect(201);
      const second = await print(id).expect(201);

      expect(second.body).toMatchObject({ ticketId: 'TKT-000002', reprint: true });
      const [reprintLine, ...rest] = second.body.ticket.lines as string[];
      expect(reprintLine).toMatch(/^\*\*\* REPRINT \d{4}-\d\d-\d\d \d\d:\d\d \*\*\*$/);
      expect(rest).toEqual(first.body.ticket.lines);
      expect(second.body.content).toContain('*** REPRINT ');

      const events = (await listAuditEvents(id)).filter((e) => e.type.startsWith('TICKET'));
      expect(events.map((e) => e.type)).toEqual(['TICKET', 'TICKET_REPRINT']);
      expect(events[1].payload).toEqual({
        ticketId: 'TKT-000002',
        reprintedAt: expect.any(String),
      });
      const composed = await http().get(ticket(id)).expect(200);
      expect(composed.body.printed).toMatchObject({ count: 2, lastTicketId: 'TKT-000002' });
      expect(composed.body.lines).toEqual(first.body.ticket.lines); // the preview has no REPRINT line
    });

    it('two prints at the same moment → one original and one reprint, never two originals', async () => {
      const id = await completed();
      const results = await Promise.all([print(id), print(id)]);
      expect(results.map((r) => r.status)).toEqual([201, 201]);
      expect(results.map((r) => r.body.reprint as boolean).sort()).toEqual([false, true]);
      const types = (await listAuditEvents(id))
        .map((e) => e.type)
        .filter((t) => t.startsWith('TICKET'));
      expect(types).toEqual(['TICKET', 'TICKET_REPRINT']);
    });
  });
});
