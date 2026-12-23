import {
  canComplete,
  completedEvent,
  completionSummary,
  confirmedCount,
  consumptionBody,
  newWriteBack,
  writeBackAttempted,
} from './completion-policy';
import type { WeighingRecordDraft } from './weighing-record';

const started = new Date('2026-12-22T08:00:00.000Z');
const completed = new Date('2026-12-22T08:21:00.000Z');

/** The prototype's actuals (FR-16 AC2): 1241.5 g, 385.4 g, 94.2 g, 23.980 kg, 9.621 kg. */
const ACTUALS: [number, string, number, number, 'g' | 'kg', string][] = [
  [1, 'DYE-1180', 1_240_000, 1_241_500, 'g', 'scale-3kg'],
  [2, 'DYE-2204', 386_000, 385_400, 'g', 'scale-3kg'],
  [3, 'DYE-4471', 94_000, 94_200, 'g', 'scale-3kg'],
  [4, 'AUX-0101', 24_000_000, 23_980_000, 'kg', 'scale-32kg'],
  [5, 'AUX-0107', 9_600_000, 9_621_000, 'kg', 'scale-32kg'],
];

const record = (
  [seq, code, target, actual, , scaleId]: (typeof ACTUALS)[number],
  result: 'IN_TOLERANCE' | 'OVERRIDDEN' = 'IN_TOLERANCE',
): WeighingRecordDraft => ({
  recordId: `R-${seq}`,
  sessionId: 'S-1',
  batchId: 'B-24187',
  seq,
  dyestuffCode: code,
  name: code,
  lotNo: `L-${seq}`,
  containerId: 'C',
  tareMg: 214_000,
  scaleId,
  actualMg: actual,
  targetMg: target,
  tolMinMg: target - 1,
  tolMaxMg: target + 1,
  result,
  stable: true,
  operatorId: 'OP-01',
  confirmedAt: completed,
  supervisorId: result === 'OVERRIDDEN' ? 'SUP-01' : null,
  overrideReason: result === 'OVERRIDDEN' ? 'r' : null,
});
const components = ACTUALS.map(([seq, , , , uom]) => ({ seq, uom }));

describe('CompletionPolicy (stories 010-011, ADR-006)', () => {
  it('a session completes only when every component is CONFIRMED (FR-16)', () => {
    const c = (states: string[]) => states.map((state) => ({ state }) as { state: 'CONFIRMED' });
    expect(canComplete(c(['CONFIRMED', 'CONFIRMED']))).toBe(true);
    expect(canComplete(c(['CONFIRMED', 'ACTIVE']))).toBe(false);
    expect(canComplete([])).toBe(false);
    expect(confirmedCount(c(['CONFIRMED', 'ACTIVE', 'CONFIRMED']))).toBe(2);
  });

  it('the prototype actuals sum to 35 322 100 mg (FR-16 AC2: "35.322 kg"); elapsed start → completion', () => {
    const summary = completionSummary(
      { startedAt: started, completedAt: completed, componentCount: 5 },
      ACTUALS.map((a) => record(a)),
    );
    expect(summary).toEqual({
      componentsWeighed: 5,
      componentCount: 5,
      allWithinTolerance: true,
      totalDispensedMg: 35_322_100,
      startedAt: started,
      completedAt: completed,
      elapsedMs: 21 * 60 * 1000,
    });
  });

  it('any OVERRIDDEN record → all within tolerance NO (FR-16 AC4, BR-13)', () => {
    const records = ACTUALS.map((a, i) => record(a, i === 2 ? 'OVERRIDDEN' : 'IN_TOLERANCE'));
    expect(
      completionSummary({ startedAt: started, completedAt: completed, componentCount: 5 }, records)
        .allWithinTolerance,
    ).toBe(false);
  });

  it('the consumption body: the bolt 002 contract, one line per record in seq order, deterministic', () => {
    const records = ACTUALS.map((a, i) => record(a, i === 2 ? 'OVERRIDDEN' : 'IN_TOLERANCE'));
    const session = { sessionId: 'S-1', operatorId: 'OP-01', completedAt: completed };
    const body = consumptionBody(session, components, [...records].reverse());
    expect(body).toEqual({
      sessionId: 'S-1',
      operator: 'OP-01',
      completedAt: '2026-12-22T08:21:00.000Z',
      lines: ACTUALS.map(([seq, code, target, actual, uom, scaleId], i) => ({
        seq,
        dyestuffCode: code,
        lotNo: `L-${seq}`,
        targetMg: target,
        actualMg: actual,
        uom,
        scaleId,
        result: i === 2 ? 'OVERRIDDEN' : 'IN_TOLERANCE',
      })),
    });
    // The same session always gives the same body, so every retry is a replay (NFR-5).
    expect(JSON.stringify(consumptionBody(session, components, records))).toBe(
      JSON.stringify(body),
    );
  });

  it('a unit the component does not know falls back to g', () => {
    const body = consumptionBody(
      { sessionId: 'S', operatorId: 'OP-01', completedAt: completed },
      [],
      [record(ACTUALS[0])],
    );
    expect(body.lines[0].uom).toBe('g');
  });

  describe('write-back transitions', () => {
    const at = new Date('2026-12-22T08:21:01.000Z');

    it('a new write-back is PENDING with the key, no attempts', () => {
      expect(newWriteBack('K-1')).toEqual({
        status: 'PENDING',
        idempotencyKey: 'K-1',
        attempts: 0,
        lastAttemptAt: null,
        lastErrorCode: null,
        postingId: null,
        confirmedAt: null,
      });
    });

    it('a failure stays PENDING with the code; the event records attempt and outcome', () => {
      const r = writeBackAttempted(
        newWriteBack('K-1'),
        { ok: false, errorCode: 'ORGATEX_UNAVAILABLE' },
        at,
        'OP-01',
      );
      expect(r.writeBack).toMatchObject({
        status: 'PENDING',
        attempts: 1,
        lastAttemptAt: at,
        lastErrorCode: 'ORGATEX_UNAVAILABLE',
        idempotencyKey: 'K-1',
      });
      expect(r.event).toEqual({
        type: 'WRITE_BACK',
        operatorId: 'OP-01',
        payload: { attempt: 1, outcome: 'FAILED', errorCode: 'ORGATEX_UNAVAILABLE' },
      });
    });

    it('success → CONFIRMED with the receipt; the error is cleared; CONFIRMED is never left', () => {
      const failed = writeBackAttempted(
        newWriteBack('K-1'),
        { ok: false, errorCode: 'X' },
        at,
        'OP-01',
      );
      const receivedAt = new Date('2026-12-22T08:21:02.000Z');
      const ok = writeBackAttempted(
        failed.writeBack,
        { ok: true, postingId: 'P-1', receivedAt },
        at,
        'OP-01',
      );
      expect(ok.writeBack).toMatchObject({
        status: 'CONFIRMED',
        attempts: 2,
        lastErrorCode: null,
        postingId: 'P-1',
        confirmedAt: receivedAt,
        idempotencyKey: 'K-1',
      });
      expect(ok.event.payload).toEqual({ attempt: 2, outcome: 'CONFIRMED', postingId: 'P-1' });
      expect(() =>
        writeBackAttempted(ok.writeBack, { ok: false, errorCode: 'X' }, at, 'OP-01'),
      ).toThrow('already CONFIRMED');
    });
  });

  it('the SESSION_COMPLETED event', () => {
    const summary = completionSummary(
      { startedAt: started, completedAt: completed, componentCount: 5 },
      ACTUALS.map((a) => record(a)),
    );
    expect(completedEvent(summary, 'K-1', 'OP-01')).toEqual({
      type: 'SESSION_COMPLETED',
      operatorId: 'OP-01',
      payload: {
        totalDispensedMg: 35_322_100,
        componentCount: 5,
        allWithinTolerance: true,
        idempotencyKey: 'K-1',
      },
    });
  });
});
