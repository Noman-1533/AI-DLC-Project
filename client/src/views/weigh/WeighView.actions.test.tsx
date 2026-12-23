import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPLETION_CONFIRMED,
  serverLive,
  TEAL_COMPONENTS,
  TEAL_RECIPE,
  tealSession,
  wedgeScan,
} from '../../__fixtures__/station';
import type { CompletionView, ConfirmResult, LiveView, SessionView } from '../../api/types';

vi.mock('../../api/station', () => ({
  getLive: vi.fn(),
  getSession: vi.fn(),
  getRecipe: vi.fn(),
  confirm: vi.fn(),
  retare: vi.fn(),
  quit: vi.fn(),
  verifyScan: vi.fn(),
}));
const station = await import('../../api/station');
const { ApiError } = await import('../../api/http');
const { WeighView } = await import('./WeighView');
const getLive = vi.mocked(station.getLive);
const getSession = vi.mocked(station.getSession);
const confirm = vi.mocked(station.confirm);
const retare = vi.mocked(station.retare);
const quit = vi.mocked(station.quit);
const verifyScan = vi.mocked(station.verifyScan);

const [blue, red, yellow, sodium, sodaAsh] = TEAL_COMPONENTS;

/** The live answer the server gives for the session's active component, set per test. */
let liveAnswer: (session: SessionView) => LiveView;
/** The session as the host holds it now (read by the mocked getLive). */
const held: { session: SessionView } = { session: tealSession(1) };

/** Every session handed back to the App, with its completion (bolt 016: V3 opens with it). */
const handedOver = vi.fn<(session: SessionView, completion?: CompletionView | null) => void>();

function Host({ initial, onLeave }: { initial: SessionView; onLeave?: () => void }) {
  const [session, setSession] = useState(initial);
  useEffect(() => {
    held.session = session;
  }, [session]);
  const onSession = (next: SessionView, completion?: CompletionView | null) => {
    handedOver(next, completion);
    setSession(next);
  };
  return (
    <WeighView session={session} onSession={onSession} onLeave={onLeave ?? (() => undefined)} />
  );
}

const key = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const okKey = () => key(/OK · Confirm/);
const message = () => screen.getByTestId('weigh-msg').textContent;
const press = (k: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(window, { key: k, ...init });

/** Confirmed session after `seq`, with the weight the server recorded. */
function afterConfirm(seq: number, actualMg: number): SessionView {
  const s = tealSession(seq + 1);
  return {
    ...s,
    components: s.components.map((c) => (c.seq === seq ? { ...c, actualMg } : c)),
  };
}

function confirmResult(seq: number, actualMg: number, nextOk = true): ConfirmResult {
  const session = afterConfirm(seq, actualMg);
  const next = session.components.find((c) => c.seq === session.activeSeq);
  const c = TEAL_COMPONENTS[seq - 1];
  return {
    record: {
      recordId: 'R-1',
      sessionId: session.sessionId,
      batchId: 'B-24187',
      seq,
      dyestuffCode: c.dyestuffCode,
      name: c.name,
      lotNo: c.lotNo,
      containerId: c.containerId ?? '',
      tareMg: c.tareMg ?? 0,
      scaleId: c.scale.scaleId,
      actualMg,
      targetMg: c.targetMg,
      tolMinMg: c.minMg,
      tolMaxMg: c.maxMg,
      result: 'IN_TOLERANCE',
      stable: true,
      operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
      confirmedAt: '2026-11-10T07:05:00.000Z',
      supervisor: null,
      overrideReason: null,
    },
    session,
    nextTare: next
      ? nextOk
        ? { seq: next.seq, scaleId: next.scale.scaleId, ok: true }
        : { seq: next.seq, scaleId: next.scale.scaleId, ok: false, errorCode: 'SCALE_UNAVAILABLE' }
      : null,
  };
}

/** Renders V2 at `activeSeq` with the live weight given, and waits for the first answer. */
async function weighAt(activeSeq: number, weightMg: number | null, onLeave?: () => void) {
  liveAnswer = (s) => {
    const c = TEAL_COMPONENTS[(s.activeSeq ?? 1) - 1];
    return serverLive(c, s.activeSeq === activeSeq ? weightMg : 0);
  };
  held.session = tealSession(activeSeq);
  render(<Host initial={held.session} onLeave={onLeave} />);
  await waitFor(() => expect(getLive).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByTestId('weighed-now').textContent).not.toBe(''));
}

describe('V2 Weigh screen actions (story 006/004, Workbook Steps 23 and 25)', () => {
  beforeEach(() => {
    for (const m of [getLive, getSession, confirm, retare, quit, verifyScan]) m.mockReset();
    handedOver.mockReset();
    vi.mocked(station.getRecipe).mockReset().mockResolvedValue(TEAL_RECIPE);
    getLive.mockImplementation(() =>
      held.session.activeSeq === null
        ? Promise.resolve({
            sessionId: held.session.sessionId,
            activeSeq: null,
            verification: null,
            overrideRequest: null,
            scale: null,
            reading: null,
            evaluation: null,
          })
        : Promise.resolve(liveAnswer(held.session)),
    );
  });
  afterEach(cleanup);

  describe('OK · Confirm (AC1, AC2)', () => {
    it.each([
      [93_400, true],
      [93_500, false],
      [94_000, false],
      [94_500, false],
      [94_600, true],
    ])('Yellow RGB at %i mg: OK disabled = %s (the server verdict)', async (mg, disabled) => {
      await weighAt(3, mg);
      await waitFor(() => expect(okKey().disabled).toBe(disabled));
    });

    it('scale offline → OK disabled', async () => {
      await weighAt(3, null);
      expect(okKey().disabled).toBe(true);
    });

    it('a wrong dyestuff → OK disabled, and the warning stays (AC1, AC5)', async () => {
      liveAnswer = () => serverLive(yellow, 94_000, { verification: 'MISMATCH' });
      held.session = tealSession(3);
      render(<Host initial={held.session} />);
      await waitFor(() => expect(message()).toBe('Wrong dyestuff — expected DYE-4471'));
      expect(okKey().disabled).toBe(true);
      expect(screen.getByRole('status').textContent).toBe(
        'WRONG DYESTUFF — SCAN THE RIGHT CONTAINER',
      );
    });

    it('OK at 94.2 g: confirm, "✓ 94.2" on the rail, Sodium Sulphate active, "3 of 5"', async () => {
      await weighAt(3, 94_200);
      confirm.mockResolvedValue(confirmResult(3, 94_200));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());

      await waitFor(() => expect(confirm).toHaveBeenCalledWith(held.session.sessionId, 3));
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Sodium Sulphate'),
      );
      const rows = screen.getAllByRole('listitem');
      expect(rows[2].querySelector('.st')?.textContent).toBe('✓ 94.2');
      expect(screen.getByText('3 of 5 components weighed')).toBeTruthy();
      expect(message()).toBe('Remazol Yellow RGB confirmed: 94.2 g');
      expect(getSession).not.toHaveBeenCalled(); // the 201 carried the new session
    });

    it('F1 confirms only while OK is enabled; a held key does not repeat', async () => {
      await weighAt(3, 93_400);
      press('F1');
      expect(confirm).not.toHaveBeenCalled();

      cleanup();
      await weighAt(3, 94_000);
      confirm.mockResolvedValue(confirmResult(3, 94_000));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      press('F1', { repeat: true });
      expect(confirm).not.toHaveBeenCalled();
      press('F1');
      await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    });

    it('no double submit: keys are disabled while confirm is in flight; a second tap is ignored', async () => {
      await weighAt(3, 94_000);
      let finish: (r: ConfirmResult) => void = () => undefined;
      confirm.mockImplementation(() => new Promise((r) => (finish = r)));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      press('F1');
      fireEvent.click(okKey());
      await waitFor(() => expect(key(/Re-tare/).disabled).toBe(true));
      expect(okKey().disabled).toBe(true);
      expect(key(/Quit/).disabled).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(1);
      await act(() => Promise.resolve(finish(confirmResult(3, 94_000))));
      await waitFor(() => expect(key(/Re-tare/).disabled).toBe(false));
    });

    it('a refused confirm (422) shows "Out of tolerance" (edge case)', async () => {
      await weighAt(3, 94_000);
      confirm.mockRejectedValue(new ApiError(422, 'OUT_OF_TOLERANCE', 'out'));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() => expect(message()).toBe('Out of tolerance'));
      expect(screen.getByRole('alert').textContent).toBe('Out of tolerance');
      expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Remazol Yellow RGB');
    });

    it.each([
      ['OUT_OF_RANGE', {}, 'Reading out of range'],
      ['SCALE_UNAVAILABLE', {}, 'Scale offline — try again'],
      ['CONTAINER_MISSING', {}, 'No container assigned'],
      [
        'IDENTITY_NOT_VERIFIED',
        { verification: 'MISMATCH', expectedCode: 'DYE-4471' },
        'Wrong dyestuff — expected DYE-4471',
      ],
      ['IDENTITY_NOT_VERIFIED', { verification: 'UNVERIFIED' }, 'Scan the dyestuff code first'],
      ['SOMETHING_ELSE', {}, 'Action failed (SOMETHING_ELSE)'],
    ])('refusal %s → its message', async (code, details, text) => {
      await weighAt(3, 94_000);
      confirm.mockRejectedValue(new ApiError(409, code, 'no', details));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() => expect(message()).toBe(text));
    });

    it('409 OUT_OF_SEQUENCE: the session is re-read and V2 follows the server', async () => {
      await weighAt(3, 94_000);
      confirm.mockRejectedValue(new ApiError(409, 'OUT_OF_SEQUENCE', 'no'));
      getSession.mockResolvedValue(afterConfirm(3, 94_000));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Sodium Sulphate'),
      );
      expect(message()).toBe('The session moved on — showing the current component');
    });

    it('the next tare failed after the commit: the confirm stands, the message asks for F2', async () => {
      await weighAt(3, 94_000);
      confirm.mockResolvedValue(confirmResult(3, 94_000, false));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() =>
        expect(message()).toBe('The scale was not tared (SCALE_UNAVAILABLE) — press Re-tare (F2)'),
      );
    });
  });

  describe('re-tare after a confirm on the same scale (plan decision 1)', () => {
    it('Blue RSPL → Red RB (both 3 kg): "Place the next empty container…" until F2', async () => {
      await weighAt(1, 1_241_500);
      confirm.mockResolvedValue(confirmResult(1, 1_241_500));
      retare.mockResolvedValue({
        seq: 2,
        scaleId: 'scale-3kg',
        reading: { weightMg: 0, stable: true, at: '2026-11-10T07:06:00.000Z' },
      });
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(red.name),
      );
      expect(message()).toBe('Place the next empty container, then Re-tare (F2)');
      expect(screen.getAllByRole('listitem')[0].querySelector('.st')?.textContent).toBe('✓ 1241.5');

      press('F2');
      await waitFor(() => expect(retare).toHaveBeenCalledWith(held.session.sessionId, 2));
      await waitFor(() => expect(message()).toBe('Scale tared'));
    });

    it('Yellow RGB (3 kg) → Sodium Sulphate (32 kg): no hint, the new scale was tared empty', async () => {
      await weighAt(3, 94_000);
      confirm.mockResolvedValue(confirmResult(3, 94_000));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(sodium.name),
      );
      expect(message()).toBe('Remazol Yellow RGB confirmed: 94.0 g');
    });
  });

  describe('Re-tare (AC3)', () => {
    it('Re-tare and F2 call re-tare; the readout follows the server (0)', async () => {
      await weighAt(3, 60_000);
      retare.mockResolvedValue({
        seq: 3,
        scaleId: 'scale-3kg',
        reading: { weightMg: 0, stable: true, at: '2026-11-10T07:06:00.000Z' },
      });
      fireEvent.click(key(/Re-tare/));
      await waitFor(() => expect(retare).toHaveBeenCalledTimes(1));
      liveAnswer = () => serverLive(yellow, 0);
      await waitFor(() => expect(screen.getByTestId('weighed-now').textContent).toContain('0.0'));
      press('F2');
      await waitFor(() => expect(retare).toHaveBeenCalledTimes(2));
    });

    it('re-tare with the scale offline → "Scale offline — try again"', async () => {
      await weighAt(3, null);
      retare.mockRejectedValue(new ApiError(503, 'SCALE_UNAVAILABLE', 'down'));
      fireEvent.click(key(/Re-tare/));
      await waitFor(() => expect(message()).toBe('Scale offline — try again'));
    });
  });

  describe('Quit (AC4)', () => {
    it('Quit opens the dialog; No and Escape close it without quitting', async () => {
      await weighAt(3, 60_000);
      fireEvent.click(key(/^Quit/));
      expect(screen.getByRole('dialog').textContent).toContain('Quit Remazol Yellow RGB?');
      fireEvent.click(key(/No, keep weighing/));
      expect(screen.queryByRole('dialog')).toBeNull();
      press('F4');
      expect(screen.getByRole('dialog')).toBeTruthy();
      press('Escape');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(quit).not.toHaveBeenCalled();
    });

    it('while the dialog is open, F1 / F2 and scans do nothing', async () => {
      await weighAt(3, 94_000);
      await waitFor(() => expect(okKey().disabled).toBe(false));
      press('F4');
      press('F1');
      press('F2');
      wedgeScan('DYE-4471');
      expect(confirm).not.toHaveBeenCalled();
      expect(retare).not.toHaveBeenCalled();
      expect(verifyScan).not.toHaveBeenCalled();
    });

    it('Yes: quit is called and V2 hands back to the queue', async () => {
      const onLeave = vi.fn();
      await weighAt(3, 60_000, onLeave);
      quit.mockResolvedValue({ seq: 3, discardedMg: 60_000, session: tealSession(3) });
      press('F4');
      fireEvent.click(key(/Yes, quit/));
      await waitFor(() => expect(quit).toHaveBeenCalledWith(held.session.sessionId, 3));
      await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1));
    });
  });

  describe('scan to verify (AC5)', () => {
    it('DYE-4471 → "✓ verified"; DYE-2204 → "Wrong dyestuff — expected DYE-4471"', async () => {
      await weighAt(3, 60_000);
      verifyScan.mockResolvedValueOnce({
        outcome: 'VERIFIED',
        scannedCode: 'DYE-4471',
        expectedCode: 'DYE-4471',
        verification: { state: 'VERIFIED', scannedCode: 'DYE-4471', at: 'x' },
      });
      wedgeScan('DYE-4471');
      await waitFor(() =>
        expect(verifyScan).toHaveBeenCalledWith(held.session.sessionId, 3, 'DYE-4471'),
      );
      await waitFor(() => expect(message()).toBe('✓ verified — DYE-4471'));
      liveAnswer = () => serverLive(yellow, 60_000, { verification: 'VERIFIED' });
      await waitFor(() => expect(screen.getByTestId('verified').textContent).toBe('✓ verified'));

      verifyScan.mockResolvedValueOnce({
        outcome: 'MISMATCH',
        scannedCode: 'DYE-2204',
        expectedCode: 'DYE-4471',
        verification: { state: 'MISMATCH', scannedCode: 'DYE-2204', at: 'y' },
      });
      wedgeScan('DYE-2204');
      await waitFor(() => expect(message()).toBe('Wrong dyestuff — expected DYE-4471'));
    });
  });

  describe('all components confirmed (bolt 016: V3 takes over)', () => {
    it('confirming Soda Ash hands the session and its completion to the App and stops polling', async () => {
      const onLeave = vi.fn();
      await weighAt(5, sodaAsh.targetMg, onLeave);
      const result = { ...confirmResult(5, sodaAsh.targetMg), completion: COMPLETION_CONFIRMED };
      confirm.mockResolvedValue(result);
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() =>
        expect(handedOver).toHaveBeenLastCalledWith(result.session, COMPLETION_CONFIRMED),
      );
      expect(screen.queryByRole('button', { name: /OK · Confirm/ })).toBeNull();
      const polls = getLive.mock.calls.length;
      await new Promise((r) => setTimeout(r, 250));
      expect(getLive.mock.calls.length).toBe(polls);
      expect(onLeave).not.toHaveBeenCalled();
    });

    it('a confirmation that did not complete the batch hands over no completion', async () => {
      await weighAt(3, yellow.targetMg);
      confirm.mockResolvedValue(confirmResult(3, yellow.targetMg));
      await waitFor(() => expect(okKey().disabled).toBe(false));
      fireEvent.click(okKey());
      await waitFor(() => expect(handedOver).toHaveBeenCalled());
      expect(handedOver.mock.lastCall?.[1]).toBeNull();
    });
  });

  it('pending rail rows are not interactive (AC7)', async () => {
    await weighAt(3, 60_000);
    const pending = screen.getAllByRole('listitem')[4];
    expect(pending.querySelector('button, a, [role="button"]')).toBeNull();
    fireEvent.click(pending);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(yellow.name);
    expect(blue.seq).toBe(1);
  });
});
