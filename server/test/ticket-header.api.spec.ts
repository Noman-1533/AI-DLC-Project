import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';

/**
 * NFR-15 / IR-16 (bolt 015): the ticket header comes from configuration. The environment is read
 * once, when the config module is first loaded, so this file sets TICKET_HEADER before it loads
 * the application (its own Jest module registry).
 */
describe('Weighing ticket header from configuration (NFR-15, IR-16)', () => {
  const saved = process.env.TICKET_HEADER;
  let app: INestApplication<App>;
  let helpers: typeof import('./test-db');

  beforeAll(async () => {
    process.env.TICKET_HEADER = 'TRAINING PLANT — TICKET';
    const { createServedTestApp } = await import('./test-app.js');
    helpers = await import('./test-db.js');
    ({ app } = (await createServedTestApp()) as { app: INestApplication<App> });
  });
  afterAll(async () => {
    if (saved === undefined) delete process.env.TICKET_HEADER;
    else process.env.TICKET_HEADER = saved;
    await request(app.getHttpServer()).post('/api/_sim/reset');
    await app.close();
  });

  it('TICKET_HEADER changes the ticket header without a code change', async () => {
    await helpers.resetWeighingSessions();
    const http = () => request(app.getHttpServer());
    const { sessionId } = (
      await http()
        .post('/api/station/sessions')
        .send({ batchId: 'B-24187', operatorId: 'OP-01' })
        .expect(201)
    ).body as { sessionId: string };
    await helpers.confirmWithRecords(sessionId, {
      1: 1_241_500,
      2: 385_400,
      3: 94_200,
      4: 23_980_000,
      5: 9_621_000,
    });
    await http().post(`/api/station/sessions/${sessionId}/complete`).expect(200);
    const res = await http().get(`/api/station/sessions/${sessionId}/ticket`).expect(200);
    expect(res.body.header).toBe('TRAINING PLANT — TICKET');
    const printed = await http()
      .post(`/api/station/sessions/${sessionId}/ticket/print`)
      .expect(201);
    expect(printed.body.content.split('\n')[0]).toBe('TRAINING PLANT — TICKET');
  });
});
