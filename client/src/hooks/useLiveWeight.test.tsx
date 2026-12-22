import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverLive, TEAL_COMPONENTS } from '../__fixtures__/station';
import type { LiveView } from '../api/types';

vi.mock('../api/station', () => ({ getLive: vi.fn() }));
const { getLive } = await import('../api/station');
const { ApiError } = await import('../api/http');
const { useLiveWeight } = await import('./useLiveWeight');
const getLiveMock = vi.mocked(getLive);

function Probe({ id }: { id: string }) {
  const { live, errorCode } = useLiveWeight(id);
  return (
    <output data-testid="probe">
      {live ? String(live.reading?.weightMg) : 'none'}|{errorCode ?? '-'}
    </output>
  );
}

const yellow = TEAL_COMPONENTS[2];
const probe = () => screen.getByTestId('probe').textContent;
/** Lets the pending promise settle, then moves the clock. */
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useLiveWeight (story 003, NFR-1: ~10 Hz polling of the live evaluation)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getLiveMock.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('polls right away, then every 100 ms, showing each new answer', async () => {
    let w = 60000;
    getLiveMock.mockImplementation(() => Promise.resolve(serverLive(yellow, (w += 1000))));
    render(<Probe id="s-1" />);
    await tick(0);
    expect(getLiveMock).toHaveBeenCalledTimes(1);
    expect(getLiveMock).toHaveBeenCalledWith('s-1');
    expect(probe()).toBe('61000|-');
    await tick(100);
    expect(getLiveMock).toHaveBeenCalledTimes(2);
    expect(probe()).toBe('62000|-');
    await tick(900);
    expect(getLiveMock).toHaveBeenCalledTimes(11); // 10 Hz
  });

  it('is sequential: a slow answer delays the next poll, requests never pile up', async () => {
    let resolve: (v: LiveView) => void = () => undefined;
    getLiveMock.mockImplementation(() => new Promise<LiveView>((r) => (resolve = r)));
    render(<Probe id="s-1" />);
    await tick(1000);
    expect(getLiveMock).toHaveBeenCalledTimes(1);
    await act(() => Promise.resolve(resolve(serverLive(yellow, 94000))));
    await tick(99);
    expect(getLiveMock).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(getLiveMock).toHaveBeenCalledTimes(2);
  });

  it('a failed poll gives its error code and polling goes on; the next answer clears it', async () => {
    getLiveMock
      .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'down'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(serverLive(yellow, 94000));
    render(<Probe id="s-1" />);
    await tick(0);
    expect(probe()).toBe('none|SERVICE_UNAVAILABLE');
    await tick(100);
    expect(probe()).toBe('none|UNKNOWN');
    await tick(100);
    expect(probe()).toBe('94000|-');
  });

  it('stops polling when the view unmounts', async () => {
    getLiveMock.mockResolvedValue(serverLive(yellow, 94000));
    const { unmount } = render(<Probe id="s-1" />);
    await tick(0);
    unmount();
    await tick(1000);
    expect(getLiveMock).toHaveBeenCalledTimes(1);
  });

  it('stops polling once the server reports every component confirmed (bolt 011)', async () => {
    getLiveMock.mockResolvedValue({
      sessionId: 's-1',
      activeSeq: null,
      verification: null,
      overrideRequest: null,
      scale: null,
      reading: null,
      evaluation: null,
    });
    function Done() {
      const { live, allConfirmed } = useLiveWeight('s-1');
      return <output data-testid="probe">{`${live === null}|${allConfirmed}`}</output>;
    }
    render(<Done />);
    await tick(0);
    expect(probe()).toBe('true|true');
    await tick(1000);
    expect(getLiveMock).toHaveBeenCalledTimes(1);
  });

  it('does not poll at all while disabled', async () => {
    getLiveMock.mockResolvedValue(serverLive(yellow, 94000));
    function Off() {
      const { live } = useLiveWeight('s-1', 100, false);
      return <output data-testid="probe">{live ? 'live' : 'none'}</output>;
    }
    render(<Off />);
    await tick(1000);
    expect(getLiveMock).not.toHaveBeenCalled();
    expect(probe()).toBe('none');
  });
});
