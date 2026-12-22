import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  serverLive,
  TEAL_COMPONENTS,
  TEAL_RECIPE,
  tealSession,
  wedgeScan,
} from '../../__fixtures__/station';
import type { ConfirmResult, LiveView, SessionView } from '../../api/types';

vi.mock('../../api/station', () => ({
  getLive: vi.fn(),
  getSession: vi.fn(),
  getRecipe: vi.fn(),
  confirm: vi.fn(),
  retare: vi.fn(),
  quit: vi.fn(),
  verifyScan: vi.fn(),
  getSupervisors: vi.fn(),
  requestOverride: vi.fn(),
  cancelOverride: vi.fn(),
  override: vi.fn(),
}));
const station = await import('../../api/station');
const { ApiError } = await import('../../api/http');
const { WeighView } = await import('./WeighView');
const getLive = vi.mocked(station.getLive);
const getSupervisors = vi.mocked(station.getSupervisors);
const requestOverride = vi.mocked(station.requestOverride);
const cancelOverride = vi.mocked(station.cancelOverride);
const override = vi.mocked(station.override);
const confirm = vi.mocked(station.confirm);
const retare = vi.mocked(station.retare);

const yellow = TEAL_COMPONENTS[2];
const PIN = '482913'; // a test value only; the client never keeps or logs it
const REQUEST = { requestedAt: '2026-11-10T07:02:00.000Z', operatorId: 'OP-01' };

/** The live answer the server gives now (tests change it to simulate the scale and the server). */
let liveNow: () => LiveView;
const held: { session: SessionView } = { session: tealSession(3) };

function Host({ onLeave }: { onLeave?: () => void }) {
  const [session, setSession] = useState(held.session);
  useEffect(() => {
    held.session = session;
  }, [session]);
  return (
    <WeighView session={session} onSession={setSession} onLeave={onLeave ?? (() => undefined)} />
  );
}

const key = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const overrideKey = () => key(/^Supervisor override$/);
const status = () => screen.getByRole('status').textContent;
const message = () => screen.getByTestId('weigh-msg').textContent;
const pinField = () => screen.getByLabelText<HTMLInputElement>('Supervisor PIN');
const reasonField = () => screen.getByLabelText<HTMLTextAreaElement>(/Reason \(required\)/);
const dialogError = () => document.querySelector('.override-error')?.textContent;
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  fireEvent.change(el, { target: { value } });

/** Yellow RGB at `weightMg` as the server would answer, with an optional open request. */
const at =
  (weightMg: number | null, opts: Parameters<typeof serverLive>[2] = {}) =>
  () =>
    serverLive(yellow, weightMg, opts);

async function show(live: () => LiveView, onLeave?: () => void) {
  liveNow = live;
  held.session = tealSession(3);
  render(<Host onLeave={onLeave} />);
  await waitFor(() => expect(screen.getByTestId('weighed-now').textContent).not.toBe(''));
}

/** Opens the dialog from the over state: the request is accepted and the server reports it. */
async function openDialog() {
  requestOverride.mockImplementation(() => {
    liveNow = at(96_400, { overrideRequest: REQUEST });
    return Promise.resolve({ seq: 3, overrideRequest: REQUEST, weightMg: 96_400 });
  });
  await waitFor(() => expect(overrideKey().disabled).toBe(false));
  fireEvent.click(overrideKey());
  await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
  await waitFor(() => expect(screen.getByText('Training Supervisor')).toBeTruthy());
}

function overrideResult(): ConfirmResult {
  const session = tealSession(4);
  session.components = session.components.map((c) =>
    c.seq === 3 ? { ...c, actualMg: 96_400, result: 'OVERRIDDEN' } : c,
  );
  return {
    record: {
      recordId: 'R-3',
      sessionId: session.sessionId,
      batchId: 'B-24187',
      seq: 3,
      dyestuffCode: 'DYE-4471',
      name: yellow.name,
      lotNo: yellow.lotNo,
      containerId: 'C-12',
      tareMg: 214_000,
      scaleId: 'scale-3kg',
      actualMg: 96_400,
      targetMg: 94_000,
      tolMinMg: 93_500,
      tolMaxMg: 94_500,
      result: 'OVERRIDDEN',
      stable: true,
      operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
      confirmedAt: '2026-11-10T07:03:00.000Z',
      supervisor: { supervisorId: 'SUP-01', name: 'Training Supervisor' },
      overrideReason: 'Re-dye agreed',
    },
    session,
    nextTare: { seq: 4, scaleId: 'scale-32kg', ok: true },
  };
}

describe('V2 overshoot panel and supervisor override (story 006/005, Workbook Step 24)', () => {
  beforeEach(() => {
    for (const m of [
      getLive,
      getSupervisors,
      requestOverride,
      cancelOverride,
      override,
      confirm,
      retare,
    ])
      m.mockReset();
    vi.mocked(station.getRecipe).mockReset().mockResolvedValue(TEAL_RECIPE);
    getLive.mockImplementation(() => Promise.resolve(liveNow()));
    getSupervisors.mockResolvedValue([
      { supervisorId: 'SUP-01', name: 'Training Supervisor', isDefault: true },
    ]);
    cancelOverride.mockResolvedValue({ seq: 3, overrideRequest: null });
  });
  afterEach(cleanup);

  describe('the over state (AC1-AC3)', () => {
    it('96.4 g: red readout, status, surplus panel with the four options, Confirm disabled, override offered', async () => {
      await show(at(96_400));
      expect(screen.getByTestId('weighed-now').dataset.zone).toBe('over');
      expect(status()).toBe('OVER TOLERANCE — SURPLUS +2.4 g');
      const panel = screen.getByRole('region', { name: 'What you can do:' });
      expect(panel.querySelector('.h')?.textContent).toBe(
        'Surplus +2.4 g (+2.6%) — over tolerance',
      );
      expect([...panel.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
        'Remove material until the weight is back in the band, then OK (F1)',
        'Re-tare (F2) and weigh again',
        'Quit (F4)',
        'Supervisor override',
      ]);
      expect(panel.textContent).not.toMatch(/recalculat|→/i); // no recalculation (ADR-005)
      expect(key(/OK · Confirm/).disabled).toBe(true);
      expect(overrideKey().disabled).toBe(false);
    });

    it('material removed into the band: the panel hides, Confirm is enabled, override is not offered', async () => {
      await show(at(96_400));
      liveNow = at(94_200);
      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'What you can do:' })).toBeNull(),
      );
      expect(key(/OK · Confirm/).disabled).toBe(false);
      expect(overrideKey().disabled).toBe(true);
    });

    it.each([
      ['scale offline', at(null)],
      ['a wrong dyestuff', at(96_400, { verification: 'MISMATCH' })],
      ['no container', at(96_400, { containerMissing: true })],
    ])('override not offered with %s', async (_label, live) => {
      await show(live);
      expect(overrideKey().disabled).toBe(true);
    });

    it('a request refused by the server (e.g. 409): message, no dialog', async () => {
      await show(at(96_400));
      requestOverride.mockRejectedValue(new ApiError(409, 'IDENTITY_NOT_VERIFIED', 'no', {}));
      fireEvent.click(overrideKey());
      await waitFor(() => expect(message()).toBe('Scan the dyestuff code first'));
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  describe('the dialog (AC4-AC7)', () => {
    it('asks for a masked PIN and a reason; the status reads OVERRIDE REQUESTED — AWAITING SUPERVISOR', async () => {
      await show(at(96_400));
      await openDialog();
      expect(requestOverride).toHaveBeenCalledWith(held.session.sessionId, 3);
      expect(pinField().type).toBe('password');
      expect(pinField().autocomplete).toBe('off');
      await waitFor(() => expect(status()).toBe('OVERRIDE REQUESTED — AWAITING SUPERVISOR'));
      expect(screen.getByRole('dialog').textContent).toContain(
        'Weighed 96.4 g · tolerance 93.5 – 94.5 g',
      );
    });

    it('an empty reason or a malformed PIN is refused locally; nothing is sent', async () => {
      await show(at(96_400));
      await openDialog();
      type(pinField(), PIN);
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(dialogError()).toBe('Enter a reason'));
      type(reasonField(), 'Re-dye agreed');
      type(pinField(), '12a');
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(dialogError()).toBe('The PIN is 4 to 12 digits'));
      expect(pinField().value).toBe('');
      expect(override).not.toHaveBeenCalled();
    });

    it('wrong PIN: "Invalid supervisor PIN", the PIN is cleared, the reason kept, the dialog stays (AC5)', async () => {
      await show(at(96_400));
      await openDialog();
      override.mockRejectedValue(new ApiError(403, 'INVALID_SUPERVISOR_PIN', 'no', { seq: 3 }));
      type(reasonField(), 'Re-dye agreed');
      type(pinField(), PIN);
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(dialogError()).toBe('Invalid supervisor PIN'));
      expect(pinField().value).toBe('');
      expect(reasonField().value).toBe('Re-dye agreed');
      expect(override).toHaveBeenCalledWith(held.session.sessionId, 3, {
        supervisorId: 'SUP-01',
        pin: PIN,
        reason: 'Re-dye agreed',
      });
    });

    it('correct PIN and reason: confirmed as OVERRIDDEN, "✓ 96.4 · OVR" on the rail, the flow advances (AC6)', async () => {
      await show(at(96_400));
      await openDialog();
      override.mockResolvedValue(overrideResult());
      type(reasonField(), '  Re-dye agreed ');
      type(pinField(), PIN);
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(override.mock.calls[0][2].reason).toBe('Re-dye agreed');
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Sodium Sulphate'),
      );
      const row = screen.getAllByRole('listitem')[2];
      expect(row.querySelector('.st')?.textContent).toBe('✓ 96.4 · OVR');
      expect(row.dataset.overridden).toBe('true');
      expect(message()).toBe('Remazol Yellow RGB confirmed as OVERRIDDEN: 96.4 g');
    });

    it('409 OVERRIDE_NOT_APPLICABLE: the dialog closes with "Weight now within tolerance — confirm normally"', async () => {
      await show(at(96_400));
      await openDialog();
      override.mockRejectedValue(new ApiError(409, 'OVERRIDE_NOT_APPLICABLE', 'no', {}));
      type(reasonField(), 'x');
      type(pinField(), PIN);
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(message()).toBe('Weight now within tolerance — confirm normally');
    });

    it('other refusals are shown in the dialog (e.g. 503)', async () => {
      await show(at(96_400));
      await openDialog();
      override.mockRejectedValue(new ApiError(503, 'SCALE_UNAVAILABLE', 'down', {}));
      type(reasonField(), 'x');
      type(pinField(), PIN);
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(dialogError()).toBe('Scale offline — try again'));
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('edge case: the weight comes back into the band while the dialog is open → it closes with the message', async () => {
      await show(at(96_400));
      await openDialog();
      type(pinField(), PIN);
      liveNow = at(94_200);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(message()).toBe('Weight now within tolerance — confirm normally');
    });

    it('Cancel and Escape withdraw the request; re-opening shows an empty PIN (AC7)', async () => {
      await show(at(96_400));
      await openDialog();
      type(pinField(), PIN);
      fireEvent.click(key(/^Cancel$/));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(cancelOverride).toHaveBeenCalledWith(held.session.sessionId, 3);
      liveNow = at(96_400);

      await openDialog();
      expect(pinField().value).toBe('');
      type(pinField(), PIN);
      await act(() => Promise.resolve(fireEvent.keyDown(window, { key: 'Escape' })));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(cancelOverride).toHaveBeenCalledTimes(2);
    });

    it('while the dialog is open, F1 / F2 and scans do nothing', async () => {
      await show(at(96_400));
      await openDialog();
      fireEvent.keyDown(window, { key: 'F1' });
      fireEvent.keyDown(window, { key: 'F2' });
      wedgeScan('DYE-4471');
      expect(confirm).not.toHaveBeenCalled();
      expect(retare).not.toHaveBeenCalled();
      expect(station.verifyScan).not.toHaveBeenCalled();
    });

    it('several supervisors: a picker with the default preselected', async () => {
      getSupervisors.mockResolvedValue([
        { supervisorId: 'SUP-02', name: 'Second Supervisor', isDefault: false },
        { supervisorId: 'SUP-01', name: 'Training Supervisor', isDefault: true },
      ]);
      await show(at(96_400));
      requestOverride.mockResolvedValue({ seq: 3, overrideRequest: REQUEST, weightMg: 96_400 });
      await waitFor(() => expect(overrideKey().disabled).toBe(false));
      fireEvent.click(overrideKey());
      const select = await screen.findByRole<HTMLSelectElement>('combobox');
      expect(select.value).toBe('SUP-01');
    });

    it('supervisors that cannot be loaded: a message, and Confirm override stays disabled', async () => {
      getSupervisors.mockRejectedValue(new ApiError(503, 'SOMETHING_DOWN', 'down'));
      await show(at(96_400));
      requestOverride.mockResolvedValue({ seq: 3, overrideRequest: REQUEST, weightMg: 96_400 });
      await waitFor(() => expect(overrideKey().disabled).toBe(false));
      fireEvent.click(overrideKey());
      await screen.findByText('Supervisors could not be loaded (SOMETHING_DOWN)');
      expect(key(/Confirm override/).disabled).toBe(true);
    });
  });

  it('the PIN never reaches the console during a wrong and a right override (NFR-13)', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m),
    );
    try {
      await show(at(96_400));
      await openDialog();
      override
        .mockRejectedValueOnce(new ApiError(403, 'INVALID_SUPERVISOR_PIN', 'no', { seq: 3 }))
        .mockResolvedValueOnce(overrideResult());
      type(reasonField(), 'Re-dye agreed');
      type(pinField(), PIN);
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(dialogError()).toBe('Invalid supervisor PIN'));
      type(pinField(), PIN);
      fireEvent.click(key(/Confirm override/));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      for (const spy of spies) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(PIN);
      }
      expect(document.body.innerHTML).not.toContain(PIN);
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });
});
