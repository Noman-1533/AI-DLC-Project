import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_ONLINE,
  completeSession,
  OPERATORS,
  QUEUE,
  SESSION,
  TICKET,
  COMPLETION_PENDING,
  WRITE_BACK_PENDING,
} from './__fixtures__/station';
import { ApiError } from './api/http';

vi.mock('./api/station', () => ({
  getOperators: vi.fn(),
  getQueue: vi.fn(),
  getStationStatus: vi.fn(),
  startSession: vi.fn(),
  getSession: vi.fn(),
  getLive: vi.fn(() => new Promise(() => undefined)),
  getRecipe: vi.fn(() => new Promise(() => undefined)),
  getSummary: vi.fn(),
  getTicket: vi.fn(),
  printTicket: vi.fn(),
  retryWriteBack: vi.fn(),
}));
vi.mock('./api/sim', () => ({
  SIM_DEVICES: ['scale-3kg', 'scale-32kg', 'scanner', 'printer', 'orgatex'],
  simGetFaults: vi.fn(() => new Promise(() => undefined)),
}));
const api = await import('./api/station');
const { App } = await import('./App');

const statusDot = (device: string) =>
  screen.getByLabelText('Station status').querySelector(`[data-device="${device}"]`) as HTMLElement;

describe('App: the station from start-up to the Weigh screen', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(api.getOperators).mockReset().mockResolvedValue(OPERATORS);
    vi.mocked(api.getQueue).mockReset().mockResolvedValue(QUEUE);
    vi.mocked(api.getStationStatus).mockReset().mockResolvedValue(ALL_ONLINE);
    vi.mocked(api.startSession)
      .mockReset()
      .mockResolvedValue({ ...SESSION, tare: null });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('start-up: the operator picker first; the queue is not loaded before an operator is chosen', async () => {
    render(<App />);
    expect(await screen.findByRole('dialog', { name: 'Select operator' })).toBeTruthy();
    expect(api.getQueue).not.toHaveBeenCalled();
  });

  it('choosing the operator shows them in the top bar and opens V1; the station id comes from the queue', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('operator-chip').textContent).toBe('Operator R. Karim · Shift A');
    expect(await screen.findByText('B-24187')).toBeTruthy();
    expect(screen.getByText('STN-01')).toBeTruthy();
  });

  it('the operator stays for the browser session: a reload goes straight to V1', async () => {
    const first = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByText('B-24187');
    first.unmount();
    render(<App />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('B-24187')).toBeTruthy();
  });

  it('works when browser storage is blocked: the picker just appears again', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('B-24187')).toBeTruthy();
    getItem.mockRestore();
    setItem.mockRestore();
  });

  it('touching B-24187 opens V2 (Weigh) with the batch crumb; the panel goes back to V1', async () => {
    sessionStorage.setItem('weighingms.operator', JSON.stringify(OPERATORS[0]));
    render(<App />);
    fireEvent.click((await screen.findByText('B-24187')).closest('tr') as HTMLElement);
    expect(await screen.findByRole('heading', { name: 'Remazol Brill. Blue RSPL' })).toBeTruthy();
    expect(screen.getByTestId('batch-crumb').textContent).toBe(
      'BATCH B-24187 · ORDER SO-9931 · MACHINE JET-04',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Back to queue' }));
    expect(await screen.findByText('B-24187')).toBeTruthy();
    expect(screen.queryByTestId('batch-crumb')).toBeNull();
  });

  it('a batch with a PENDING write-back reopens on V3; Next batch (F3) goes back to the queue (bolt 016)', async () => {
    sessionStorage.setItem('weighingms.operator', JSON.stringify(OPERATORS[0]));
    const pending = completeSession(WRITE_BACK_PENDING);
    vi.mocked(api.startSession).mockRejectedValue(
      new ApiError(409, 'BATCH_ALREADY_WEIGHED', 'x', { sessionId: pending.sessionId }),
    );
    vi.mocked(api.getSession).mockResolvedValue(pending);
    vi.mocked(api.getSummary).mockResolvedValue(COMPLETION_PENDING);
    vi.mocked(api.getTicket).mockResolvedValue(TICKET);
    render(<App />);
    fireEvent.click((await screen.findByText('B-24187')).closest('tr') as HTMLElement);
    expect(await screen.findByText('Batch B-24187 weighed')).toBeTruthy();
    expect(await screen.findByText('PENDING · OrgaTEX unavailable')).toBeTruthy();
    expect(screen.getByTestId('batch-crumb')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'F3' });
    expect(await screen.findByText('B-24187')).toBeTruthy();
    expect(screen.queryByText('Batch B-24187 weighed')).toBeNull();
  });

  it('the training panel sits outside the device frame', async () => {
    const { container } = render(<App />);
    const panel = await screen.findByRole('region', { name: 'TRAINING SIMULATION' });
    expect(container.querySelector('.device')?.contains(panel)).toBe(false);
  });

  describe('status strip polling (story 001 AC3)', () => {
    it('polls every second; a scale fault turns its dot red on the next poll (within 2 s)', async () => {
      vi.useFakeTimers();
      render(<App />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(statusDot('scale3kg').dataset.state).toBe('up');
      vi.mocked(api.getStationStatus).mockResolvedValue({
        ...ALL_ONLINE,
        scale3kg: { state: 'offline', errorCode: 'SCALE_UNAVAILABLE', checkedAt: '' },
      });
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(statusDot('scale3kg').dataset.state).toBe('down');
      expect(api.getStationStatus).toHaveBeenCalledTimes(2);
    });

    it('status endpoint unreachable → all dots grey and "Station server not reachable" (edge case)', async () => {
      vi.mocked(api.getStationStatus).mockRejectedValue(
        new ApiError(0, 'NETWORK_UNREACHABLE', 'down'),
      );
      render(<App />);
      expect((await screen.findByText('Station server not reachable')).getAttribute('role')).toBe(
        'alert',
      );
      expect(statusDot('orgatex').dataset.state).toBe('unknown');
    });

    it('the banner goes away when the server answers again', async () => {
      vi.useFakeTimers();
      vi.mocked(api.getStationStatus).mockRejectedValueOnce(new Error('down'));
      render(<App />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByText('Station server not reachable')).toBeTruthy();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(screen.queryByText('Station server not reachable')).toBeNull();
    });

    it('stops polling when the station screen closes', async () => {
      vi.useFakeTimers();
      const { unmount } = render(<App />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      unmount();
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(api.getStationStatus).toHaveBeenCalledTimes(1);
    });
  });
});
