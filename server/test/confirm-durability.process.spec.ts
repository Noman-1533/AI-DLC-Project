import { ChildProcess, execSync, spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { randomInt } from 'node:crypto';
import {
  addTestSupervisor,
  confirmComponents,
  confirmWithRecords,
  listAuditEvents,
  listRecords,
  resetWeighingSessions,
  withTestPrisma,
} from './test-db';

/**
 * NFR-3 durability (bolt 010 design decision 9): a confirmation answered 201 is committed. The
 * built server runs as a CHILD PROCESS on the test database; right after the 201 it is killed
 * hard (no shutdown hooks), and the record is then read straight from the database. A second
 * process then resumes the batch at the next component (NFR-4).
 */
const PORT = 3987;
const API = `http://localhost:${PORT}/api`;
const SERVER_DIR = resolve(__dirname, '..');

describe('confirm durability: kill the server right after 201 (NFR-3)', () => {
  let server: ChildProcess | null = null;
  let output = '';

  const boot = async () => {
    output = '';
    server = spawn(process.execPath, ['dist/main.js'], {
      cwd: SERVER_DIR,
      env: {
        ...process.env, // DATABASE_URL is already the test database (test-env.ts)
        PORT: String(PORT),
        ORGATEX_BASE_URL: API,
        SCALE_BASE_URL: API,
        SCANNER_BASE_URL: API,
        PRINTER_BASE_URL: API,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout?.on('data', (d: Buffer) => (output += d.toString()));
    server.stderr?.on('data', (d: Buffer) => (output += d.toString()));
    const deadline = Date.now() + 120_000; // a cold start on this machine can take a while
    while (Date.now() < deadline) {
      if (server.exitCode !== null) throw new Error(`The server exited:\n${output}`);
      try {
        if ((await fetch(`${API}/station/operators`)).ok) return;
      } catch {
        // not listening yet
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`The server did not start within 120 s:\n${output}`);
  };

  const killHard = async () => {
    const child = server;
    server = null;
    if (!child || child.exitCode !== null) return;
    const exited = new Promise((r) => child.once('exit', r));
    child.kill('SIGKILL'); // no graceful shutdown: TerminateProcess on Windows
    await exited;
  };

  const post = (path: string, body?: object) =>
    fetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  beforeAll(() => {
    execSync('npx nest build', { cwd: SERVER_DIR, stdio: 'pipe' });
  }, 300_000); // nest build: 15 s to 2 min on this machine
  beforeEach(resetWeighingSessions);
  afterEach(killHard);
  afterAll(resetWeighingSessions);

  it('the record, the CONFIRMED state and the event survive a hard kill after 201; a new process resumes at seq 2', async () => {
    await boot();
    expect((await post('/_sim/reset')).status).toBe(200);
    const start = await post('/station/sessions', { batchId: 'B-24187', operatorId: 'OP-01' });
    expect(start.status).toBe(201);
    const { sessionId } = (await start.json()) as { sessionId: string };
    await post('/_sim/scales/scale-3kg/set-weight', { weightMg: 1_241_500 });

    const confirm = await post(`/station/sessions/${sessionId}/components/1/confirm`);
    expect(confirm.status).toBe(201);
    const { record } = (await confirm.json()) as { record: { recordId: string } };
    await killHard(); // immediately after the 201

    const [stored] = await listRecords(sessionId);
    expect(stored).toMatchObject({
      recordId: record.recordId,
      seq: 1,
      dyestuffCode: 'DYE-1180',
      actualMg: 1_241_500,
      result: 'IN_TOLERANCE',
    });
    const components = await withTestPrisma((prisma) =>
      prisma.sessionComponent.findMany({ where: { sessionId }, orderBy: { seq: 'asc' } }),
    );
    expect(components.slice(0, 2).map((c) => [c.seq, c.state, c.actualMg])).toEqual([
      [1, 'CONFIRMED', 1_241_500],
      [2, 'ACTIVE', null],
    ]);
    expect((await listAuditEvents(sessionId)).map((e) => e.type)).toContain('COMPONENT_CONFIRMED');

    await boot(); // a fresh process: state comes only from the database (NFR-4)
    const resumed = await post('/station/sessions', { batchId: 'B-24187', operatorId: 'OP-01' });
    expect(resumed.status).toBe(200);
    expect(await resumed.json()).toMatchObject({ sessionId, isResume: true, activeSeq: 2 });
  }, 300_000);

  it('an OVERRIDDEN record and its OVERRIDE event survive a hard kill after the override 201 (bolt 012)', async () => {
    const pin = String(randomInt(100_000, 999_999)); // generated per run: nothing secret in the code
    await addTestSupervisor('SUP-P1', 'Process Test Supervisor', pin);
    await boot();
    expect((await post('/_sim/reset')).status).toBe(200);
    const start = await post('/station/sessions', { batchId: 'B-24187', operatorId: 'OP-01' });
    const { sessionId } = (await start.json()) as { sessionId: string };
    await confirmComponents(sessionId, [1, 2]);
    await post('/station/sessions', { batchId: 'B-24187', operatorId: 'OP-01' }); // resume at seq 3
    await post('/_sim/scales/scale-3kg/set-weight', { weightMg: 96_400 });

    const res = await post(`/station/sessions/${sessionId}/components/3/override`, {
      supervisorId: 'SUP-P1',
      pin,
      reason: 'Durability check',
    });
    expect(res.status).toBe(201);
    const { record } = (await res.json()) as { record: { recordId: string } };
    await killHard(); // immediately after the 201

    const stored = (await listRecords(sessionId)).find((r) => r.seq === 3);
    expect(stored).toMatchObject({
      recordId: record.recordId,
      actualMg: 96_400,
      result: 'OVERRIDDEN',
      supervisorId: 'SUP-P1',
      overrideReason: 'Durability check',
    });
    const types = (await listAuditEvents(sessionId)).map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(['OVERRIDE', 'COMPONENT_CONFIRMED']));
  }, 300_000);

  it('a write-back PENDING at a hard kill is still PENDING after restart; Retry → CONFIRMED, one posting (bolt 014)', async () => {
    await boot();
    expect((await post('/_sim/reset')).status).toBe(200);
    const start = await post('/station/sessions', { batchId: 'B-24187', operatorId: 'OP-01' });
    const { sessionId } = (await start.json()) as { sessionId: string };
    await confirmWithRecords(sessionId, { 1: 1_241_500, 2: 385_400, 3: 94_200, 4: 23_980_000 });
    await post('/station/sessions', { batchId: 'B-24187', operatorId: 'OP-01' }); // resume at seq 5
    await post('/_sim/scales/scale-32kg/set-weight', { weightMg: 9_621_000 });
    await post('/_sim/orgatex/fault', { unavailable: true });

    const res = await post(`/station/sessions/${sessionId}/components/5/confirm`);
    expect(res.status).toBe(201);
    const { completion } = (await res.json()) as {
      completion: { writeBack: { status: string; idempotencyKey: string } };
    };
    expect(completion.writeBack.status).toBe('PENDING');
    await killHard(); // the OrgaTEX fault is in memory: a restart clears it

    await boot(); // a fresh process: the write-back state comes only from the database
    const summary = await fetch(`${API}/station/sessions/${sessionId}/summary`);
    expect(((await summary.json()) as { writeBack: { status: string } }).writeBack.status).toBe(
      'PENDING',
    );
    const retry = await post(`/station/sessions/${sessionId}/write-back`);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({
      status: 'CONFIRMED',
      idempotencyKey: completion.writeBack.idempotencyKey,
      attempts: 2,
    });
    const postings = (await (
      await fetch(`${API}/_sim/orgatex/postings?batchId=B-24187`)
    ).json()) as { items: { idempotencyKey: string }[] };
    expect(postings.items.map((p) => p.idempotencyKey)).toEqual([
      completion.writeBack.idempotencyKey,
    ]);
  }, 300_000);
});
