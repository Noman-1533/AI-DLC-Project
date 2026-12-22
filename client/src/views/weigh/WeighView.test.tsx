import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverLive, TEAL_COMPONENTS, TEAL_RECIPE, tealSession } from '../../__fixtures__/station';
import type { LiveView, SessionView } from '../../api/types';

vi.mock('../../api/station', () => ({
  getLive: vi.fn(),
  getSession: vi.fn(),
  getRecipe: vi.fn(),
}));
const station = await import('../../api/station');
const { ApiError } = await import('../../api/http');
const { WeighView } = await import('./WeighView');
const getLive = vi.mocked(station.getLive);
const getSession = vi.mocked(station.getSession);
const getRecipe = vi.mocked(station.getRecipe);

const [blue, , yellow, sodium] = TEAL_COMPONENTS;

/** Holds the session like App does, so a re-read session re-renders the view. */
function Host({
  initial,
  onSession,
}: {
  initial: SessionView;
  onSession?: (s: SessionView) => void;
}) {
  const [session, setSession] = useState(initial);
  return (
    <WeighView
      session={session}
      onSession={(s) => {
        onSession?.(s);
        setSession(s);
      }}
      onLeave={() => undefined}
    />
  );
}

/** A readout cell or the caption as read aloud: its parts joined by single spaces. */
const text = (testId: string) =>
  [...screen.getByTestId(testId).children]
    .map((c) => c.textContent)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
const status = () => screen.getByRole('status').textContent;
const confirmKey = () => screen.getByRole<HTMLButtonElement>('button', { name: /OK · Confirm/ });
const bar = () => screen.getByRole('progressbar', { name: 'Weighing progress' });

/** Renders V2 with the live answer given and waits until it is on screen. */
async function showLive(session: SessionView, live: LiveView | (() => Promise<LiveView>)) {
  if (typeof live === 'function') getLive.mockImplementation(live);
  else getLive.mockResolvedValue(live);
  render(<Host initial={session} />);
  await waitFor(() => expect(getLive).toHaveBeenCalled());
}

describe('V2 Weigh screen (story 003, Workbook Steps 20-22)', () => {
  beforeEach(() => {
    getLive.mockReset();
    getSession.mockReset();
    getRecipe.mockReset().mockResolvedValue(TEAL_RECIPE);
  });
  afterEach(cleanup);

  describe('layout (Step 20)', () => {
    it('shows the rail, header, scale badge, readout, bar, status and keys for Blue RSPL', async () => {
      await showLive(tealSession(1), serverLive(blue, 0));
      await waitFor(() => expect(text('weighed-now')).toBe('Weighed now 0.0 g'));

      const rail = screen.getByRole('complementary', { name: 'Recipe · Teal 4C' });
      expect(within(rail).getByText('B-24187')).toBeTruthy();
      expect(within(rail).getByText('0 of 5 components weighed')).toBeTruthy();
      expect(
        within(rail)
          .getAllByRole('listitem')
          .map((li) => li.dataset.state),
      ).toEqual(['active', 'pending', 'pending', 'pending', 'pending']);

      expect(screen.getByRole('heading', { name: 'Remazol Brill. Blue RSPL' })).toBeTruthy();
      expect(
        screen.getByText('DYE-1180 · LOT 2026-0341 · CONTAINER C-09 · TARE 214.0 g'),
      ).toBeTruthy();
      expect(screen.getByText('3 kg precision').closest('.scale-badge')?.textContent).toBe(
        'Scale selected3 kg precisionautomatic',
      );
      expect(text('still-to-weigh')).toBe('Still to weigh 1240.0 g');
      expect(text('target')).toBe('Target 1240.0 g');
      expect(text('bar-caption')).toBe('0 TOLERANCE ±6.0 g (1234.0 – 1246.0) 1653.3 g');
      expect(status()).toBe('DISPENSE — 1240.0 g REMAINING');
      expect(
        ['OK · Confirm', 'Re-tare', 'Quit', 'Supervisor override'].map(
          (k) => screen.getByRole<HTMLButtonElement>('button', { name: new RegExp(k) }).disabled,
        ),
        // At 0 g OK · Confirm is off (canConfirm false). Override is offered: 0 g is under
        // tolerance and ADR-005 allows an override on both sides of the band.
      ).toEqual([true, false, false, false]);
    });

    it('rail rows: swatch colours come from the station recipe, confirmed rows show the recorded weight', async () => {
      await showLive(tealSession(3), serverLive(yellow, 0));
      await waitFor(() => expect(getRecipe).toHaveBeenCalledWith('B-24187'));
      const rows = screen.getAllByRole('listitem');
      await waitFor(() =>
        expect(
          rows.map((r) => (r.querySelector('.swatch') as HTMLElement).style.background),
        ).toEqual([
          'rgb(31, 79, 168)',
          'rgb(184, 37, 58)',
          'rgb(217, 165, 32)',
          'rgb(201, 210, 220)',
          'rgb(228, 234, 240)',
        ]),
      );
      expect(rows.map((r) => r.querySelector('.st')?.textContent)).toEqual([
        '✓ 1240.0',
        '✓ 386.0',
        'WEIGHING',
        'PENDING',
        'PENDING',
      ]);
      expect(rows.map((r) => r.querySelector('.qty')?.textContent)).toEqual([
        '1240.0 g',
        '386.0 g',
        '94.0 g',
        '24.000 kg',
        '9.600 kg',
      ]);
      expect(screen.getByText('2 of 5 components weighed')).toBeTruthy();
    });

    it('swatches stay grey (the dim token) when the recipe read fails', async () => {
      getRecipe.mockReset().mockRejectedValue(new ApiError(503, 'ORGATEX_UNAVAILABLE', 'x'));
      await showLive(tealSession(1), serverLive(blue, 0));
      await waitFor(() => expect(getRecipe).toHaveBeenCalled());
      const swatch = screen.getAllByRole('listitem')[0].querySelector('.swatch') as HTMLElement;
      expect(swatch.style.background).toBe('var(--hmi-dim)');
    });

    it('rail rows are not selectable: no buttons or links in the rail', async () => {
      await showLive(tealSession(1), serverLive(blue, 0));
      const rail = screen.getByRole('complementary');
      expect(within(rail).queryAllByRole('button')).toEqual([]);
      expect(within(rail).queryAllByRole('link')).toEqual([]);
    });
  });

  describe('Yellow RGB, target 94.0 g ±0.5 g on 3 kg precision (Steps 21-22)', () => {
    it('at 60 g: weighed now 60.0 g, still to weigh 34.0 g, under the band, cannot confirm', async () => {
      await showLive(tealSession(3), serverLive(yellow, 60000));
      await waitFor(() => expect(text('weighed-now')).toBe('Weighed now 60.0 g'));
      expect(text('still-to-weigh')).toBe('Still to weigh 34.0 g');
      expect(text('target')).toBe('Target 94.0 g');
      expect(text('bar-caption')).toBe('0 TOLERANCE ±0.5 g (93.5 – 94.5) 125.3 g');
      expect(status()).toBe('DISPENSE — 34.0 g REMAINING');
      expect(screen.getByTestId('weighed-now').dataset.zone).toBe('under');
      expect(bar().getAttribute('aria-valuenow')).toBe('48'); // 60 / 125.333
      expect(confirmKey().disabled).toBe(true);
      expect(screen.getByText('3 kg precision')).toBeTruthy();
      expect(
        screen.getByText('DYE-4471 · LOT 2026-0387 · CONTAINER C-12 · TARE 214.0 g'),
      ).toBeTruthy();
    });

    it.each([
      // weight, zone, status, can confirm (Workbook Step 22 table)
      [93400, 'near', 'DISPENSE — 0.6 g REMAINING', false],
      [93500, 'ok', 'WITHIN TOLERANCE — PRESS OK TO CONFIRM', true],
      [94000, 'ok', 'WITHIN TOLERANCE — PRESS OK TO CONFIRM', true],
      [94500, 'ok', 'WITHIN TOLERANCE — PRESS OK TO CONFIRM', true],
      [94600, 'over', 'OVER TOLERANCE — SURPLUS +0.6 g', false],
    ])('%i mg → zone %s, "%s", confirm enabled: %s', async (mg, zone, line, canConfirm) => {
      await showLive(tealSession(3), serverLive(yellow, mg));
      await waitFor(() => expect(status()).toBe(line));
      expect(screen.getByRole('status').dataset.zone).toBe(zone);
      expect(bar().dataset.zone).toBe(zone);
      expect(confirmKey().disabled).toBe(!canConfirm);
    });

    it('the band and target line are placed from the server limits on the server bar max', async () => {
      await showLive(tealSession(3), serverLive(yellow, 94000));
      await waitFor(() => expect(status()).toContain('WITHIN'));
      const band = document.querySelector('.band') as HTMLElement;
      const target = document.querySelector('.target-line') as HTMLElement;
      // 93.5 / 125.333 = 74.6 %, 94.0 / 125.333 = 75.0 %
      expect(parseFloat(band.style.left)).toBeCloseTo(74.6, 1);
      expect(parseFloat(target.style.left)).toBeCloseTo(75.0, 1);
    });

    it('the UI shows the server verdict even when it disagrees with the numbers (no rule in the UI)', async () => {
      const live = serverLive(yellow, 94000);
      live.evaluation = {
        ...live.evaluation,
        zone: 'OVER',
        surplusMg: 0,
        canConfirm: false,
        blockedBy: 'OVER_TOLERANCE',
      };
      await showLive(tealSession(3), live);
      await waitFor(() => expect(status()).toBe('OVER TOLERANCE — SURPLUS +0.0 g'));
      expect(confirmKey().disabled).toBe(true);
    });
  });

  describe('blocked states', () => {
    it('scale offline: SCALE OFFLINE in the readout and the status line, confirm disabled', async () => {
      await showLive(tealSession(3), serverLive(yellow, null));
      await waitFor(() => expect(status()).toBe('SCALE OFFLINE'));
      expect(text('weighed-now')).toBe('Weighed now SCALE OFFLINE');
      expect(text('still-to-weigh')).toBe('Still to weigh 94.0 g');
      expect(screen.getByTestId('weighed-now').dataset.zone).toBe('offline');
      expect(confirmKey().disabled).toBe(true);
    });

    it('when the scale recovers, the live weight returns with the same component', async () => {
      let online = false;
      await showLive(tealSession(3), () =>
        Promise.resolve(serverLive(yellow, online ? 94000 : null)),
      );
      await waitFor(() => expect(status()).toBe('SCALE OFFLINE'));
      online = true;
      await waitFor(() => expect(text('weighed-now')).toBe('Weighed now 94.0 g'));
      expect(status()).toBe('WITHIN TOLERANCE — PRESS OK TO CONFIRM');
      expect(screen.getByRole('heading', { name: 'Remazol Yellow RGB' })).toBeTruthy();
      expect(confirmKey().disabled).toBe(false);
      expect(getSession).not.toHaveBeenCalled();
    });

    it('a reading out of the scale range: READING OUT OF RANGE, confirm disabled', async () => {
      await showLive(tealSession(3), serverLive(yellow, 94000, { capacityMg: 90000 }));
      await waitFor(() => expect(status()).toBe('READING OUT OF RANGE'));
      expect(confirmKey().disabled).toBe(true);
    });

    it('no container assigned: NO CONTAINER ASSIGNED in the status and the header', async () => {
      const session = tealSession(3);
      session.components[2] = { ...session.components[2], containerId: null, tareMg: null };
      await showLive(session, serverLive(yellow, 94000, { containerMissing: true }));
      await waitFor(() => expect(status()).toBe('NO CONTAINER ASSIGNED'));
      expect(screen.getByText('DYE-4471 · LOT 2026-0387 · NO CONTAINER')).toBeTruthy();
      expect(confirmKey().disabled).toBe(true);
    });

    it('the live read fails: NO DATA and the error code, confirm disabled', async () => {
      await showLive(tealSession(3), () =>
        Promise.reject(new ApiError(404, 'SESSION_NOT_FOUND', 'gone')),
      );
      await waitFor(() => expect(status()).toBe('LIVE WEIGHT UNAVAILABLE (SESSION_NOT_FOUND)'));
      expect(text('weighed-now')).toBe('Weighed now NO DATA');
      expect(confirmKey().disabled).toBe(true);
    });
  });

  describe('Sodium Sulphate on the 32 kg floor scale (kg, Step 21 scale switch)', () => {
    it('shows kg with 3 decimals and the 32 kg floor badge', async () => {
      await showLive(tealSession(4), serverLive(sodium, 23880000));
      await waitFor(() => expect(status()).toBe('WITHIN TOLERANCE — PRESS OK TO CONFIRM'));
      expect(text('weighed-now')).toBe('Weighed now 23.880 kg');
      expect(text('still-to-weigh')).toBe('Still to weigh 0.120 kg');
      expect(text('target')).toBe('Target 24.000 kg');
      expect(text('bar-caption')).toBe('0 TOLERANCE ±0.120 kg (23.880 – 24.120) 32.000 kg');
      expect(
        screen.getByText('AUX-0101 · LOT 2026-0112 · CONTAINER D-03 · TARE 1.850 kg'),
      ).toBeTruthy();
      expect(document.querySelector('.scale-badge')?.getAttribute('data-scale')).toBe('scale-32kg');
      expect(screen.getByText('32 kg floor')).toBeTruthy();
      expect(confirmKey().disabled).toBe(false);
    });

    it('when the server moves on from Yellow RGB, the session is re-read once and V2 switches to 32 kg', async () => {
      getSession.mockResolvedValue(tealSession(4));
      const onSession = vi.fn();
      getLive.mockImplementation(() => Promise.resolve(serverLive(sodium, 0)));
      render(<Host initial={tealSession(3)} onSession={onSession} />);

      await waitFor(() =>
        expect(screen.getByRole('heading', { name: 'Sodium Sulphate' })).toBeTruthy(),
      );
      expect(getSession).toHaveBeenCalledExactlyOnceWith(tealSession(3).sessionId);
      expect(onSession).toHaveBeenCalledWith(tealSession(4));
      expect(screen.getByText('32 kg floor')).toBeTruthy();
      await waitFor(() => expect(text('weighed-now')).toBe('Weighed now 0.000 kg'));
      expect(status()).toBe('DISPENSE — 24.000 kg REMAINING');
      await new Promise((r) => setTimeout(r, 350)); // several more polls
      expect(getSession).toHaveBeenCalledTimes(1);
    });

    it('a failed re-read is retried on a later poll', async () => {
      getSession
        .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'x'))
        .mockResolvedValue(tealSession(4));
      getLive.mockImplementation(() => Promise.resolve(serverLive(sodium, 0)));
      render(<Host initial={tealSession(3)} />);
      await waitFor(() =>
        expect(screen.getByRole('heading', { name: 'Sodium Sulphate' })).toBeTruthy(),
      );
      expect(getSession).toHaveBeenCalledTimes(2);
    });
  });
});
