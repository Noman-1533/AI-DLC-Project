import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  completeSession,
  QUEUE,
  SESSION,
  WRITE_BACK_PENDING,
  wedgeScan,
} from '../__fixtures__/station';
import { ApiError } from '../api/http';
import type { StationQueue } from '../api/types';
import { hhmm } from '../format';

vi.mock('../api/station', () => ({
  getQueue: vi.fn(),
  startSession: vi.fn(),
  getSession: vi.fn(),
}));
const { getQueue, getSession, startSession } = await import('../api/station');
const { QueueView } = await import('./QueueView');
const getQueueMock = vi.mocked(getQueue);
const startSessionMock = vi.mocked(startSession);
const getSessionMock = vi.mocked(getSession);

const refuse = (status: number, code: string) => new ApiError(status, code, code);

function renderQueue(scannerEnabled = true) {
  const onStarted = vi.fn();
  const onStationId = vi.fn();
  render(
    <QueueView
      operatorId="OP-01"
      scannerEnabled={scannerEnabled}
      onStationId={onStationId}
      onStarted={onStarted}
    />,
  );
  return { onStarted, onStationId };
}

const row = (batchId: string) => screen.getByText(batchId).closest('tr') as HTMLTableRowElement;
const rows = () => screen.getAllByRole('row').slice(1) as HTMLTableRowElement[];

describe('QueueView: V1 Select batch (story 002, Workbook Step 19)', () => {
  beforeEach(() => {
    getQueueMock.mockReset().mockResolvedValue(QUEUE);
    startSessionMock.mockReset().mockResolvedValue({ ...SESSION, tare: null });
    getSessionMock.mockReset();
  });
  afterEach(cleanup);

  describe('the queue from GET /api/station/batches (AC1)', () => {
    it('shows the columns and the four batches from the API, in its order', async () => {
      const { onStationId } = renderQueue();
      await screen.findByText('B-24187');
      expect(
        within(screen.getAllByRole('row')[0])
          .getAllByRole('columnheader')
          .map((h) => h.textContent),
      ).toEqual(['Batch', 'Order', 'Machine', 'Fabric / lot', 'Shade', 'Comp.', 'Status']);
      expect(rows().map((r) => r.cells[0].textContent)).toEqual([
        'B-24187',
        'B-24188',
        'B-24190',
        'B-24191',
      ]);
      expect([...row('B-24190').cells].map((c) => c.textContent)).toEqual([
        'B-24190',
        'SO-9944',
        'JET-02',
        'CVC fleece · 310 kg',
        'Navy 12',
        '7',
        'QUEUED',
      ]);
      expect(onStationId).toHaveBeenCalledWith('STN-01');
      expect(getQueueMock).toHaveBeenCalledTimes(1);
    });

    it('shows when OrgaTEX sent the queue, as station-local hh:mm', async () => {
      renderQueue();
      const time = hhmm(new Date(QUEUE.receivedAt));
      expect(
        await screen.findByText(`Or touch a row below. Queue received from OrgaTEX at ${time}.`),
      ).toBeTruthy();
      expect(screen.getByText('Scan a batch card to begin')).toBeTruthy();
    });

    it('status chips: QUEUED rows dimmed; WEIGHING amber and touchable (resume edge case)', async () => {
      const queue: StationQueue = {
        ...QUEUE,
        items: QUEUE.items.map((i) =>
          i.batchId === 'B-24188'
            ? { ...i, status: 'WEIGHING', isSelectable: false, isResumable: true }
            : i,
        ),
      };
      getQueueMock.mockResolvedValue(queue);
      renderQueue();
      await screen.findByText('B-24188');
      expect(within(row('B-24188')).getByText('WEIGHING').className).toBe('tag now');
      expect(row('B-24188').className).toBe('');
      expect(row('B-24190').className).toBe('blocked');
      expect(within(row('B-24187')).getByText('RELEASED').className).toBe('tag');

      fireEvent.click(row('B-24188'));
      expect(startSessionMock).toHaveBeenCalledWith('B-24188', 'OP-01');
    });

    it('a status the strings file does not know is shown as sent', async () => {
      getQueueMock.mockResolvedValue({
        ...QUEUE,
        items: [{ ...QUEUE.items[0], status: 'ON_HOLD' as never }],
      });
      renderQueue();
      expect(await screen.findByText('ON_HOLD')).toBeTruthy();
    });

    it('an empty queue → "No batches released for STN-01" (edge case)', async () => {
      getQueueMock.mockResolvedValue({ ...QUEUE, items: [] });
      renderQueue();
      expect(await screen.findByText('No batches released for STN-01')).toBeTruthy();
      expect(screen.queryByRole('table')).toBeNull();
    });

    it('shows "Loading the batch queue…" until the API answers', () => {
      getQueueMock.mockReturnValue(new Promise(() => undefined));
      renderQueue();
      expect(screen.getByText('Loading the batch queue…')).toBeTruthy();
    });
  });

  describe('touch selection (AC2, AC4)', () => {
    it('touching B-24187 starts it on the server and hands the session over (V2 opens)', async () => {
      const { onStarted } = renderQueue();
      await screen.findByText('B-24187');
      fireEvent.click(row('B-24187'));
      expect(startSessionMock).toHaveBeenCalledWith('B-24187', 'OP-01');
      expect(screen.getByText('Starting B-24187…')).toBeTruthy();
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledWith({ ...SESSION, tare: null }));
    });

    it('touching QUEUED B-24190 → the server refuses → "Batch not released", V1 stays', async () => {
      startSessionMock.mockRejectedValue(refuse(409, 'BATCH_NOT_RELEASED'));
      const { onStarted } = renderQueue();
      await screen.findByText('B-24190');
      fireEvent.click(row('B-24190'));
      expect((await screen.findByRole('alert')).textContent).toBe('Batch not released');
      expect(onStarted).not.toHaveBeenCalled();
      expect(rows()).toHaveLength(4);
      expect(screen.queryByText(/Starting/)).toBeNull();
    });

    it('a second touch while a start is running is ignored', async () => {
      startSessionMock.mockReturnValue(new Promise(() => undefined));
      renderQueue();
      await screen.findByText('B-24187');
      fireEvent.click(row('B-24187'));
      fireEvent.click(row('B-24188'));
      expect(startSessionMock).toHaveBeenCalledTimes(1);
    });

    it('the next attempt clears the previous message', async () => {
      startSessionMock.mockRejectedValueOnce(refuse(409, 'BATCH_NOT_RELEASED'));
      startSessionMock.mockReturnValueOnce(new Promise(() => undefined));
      renderQueue();
      await screen.findByText('B-24190');
      fireEvent.click(row('B-24190'));
      await screen.findByRole('alert');
      fireEvent.click(row('B-24187'));
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it.each([
      ['BATCH_ALREADY_WEIGHED', 409, 'Batch already weighed'],
      ['ORGATEX_UNAVAILABLE', 503, 'OrgaTEX unavailable'],
      ['NETWORK_UNREACHABLE', 0, 'Station server not reachable'],
      ['SOMETHING_NEW', 500, 'Could not start batch B-24187 (SOMETHING_NEW)'],
    ])('a start refused with %s (HTTP %i) shows "%s"', async (code, status, text) => {
      startSessionMock.mockRejectedValue(refuse(status, code));
      renderQueue();
      await screen.findByText('B-24187');
      fireEvent.click(row('B-24187'));
      expect((await screen.findByRole('alert')).textContent).toBe(text);
    });

    it('touch works without the scanner (scanner offline, AC7)', async () => {
      const { onStarted } = renderQueue(false);
      await screen.findByText('B-24187');
      fireEvent.click(row('B-24187'));
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalled());
    });
  });

  describe('scan selection (AC3, AC5)', () => {
    it('"B-24187" + Enter from the wedge does the same as touching the row', async () => {
      const { onStarted } = renderQueue();
      await screen.findByText('B-24187');
      act(() => wedgeScan('B-24187'));
      expect(startSessionMock).toHaveBeenCalledWith('B-24187', 'OP-01');
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledWith({ ...SESSION, tare: null }));
    });

    it('an unknown scanned code → "Batch not found"', async () => {
      startSessionMock.mockRejectedValue(refuse(404, 'BATCH_NOT_FOUND'));
      const { onStarted } = renderQueue();
      await screen.findByText('B-24187');
      act(() => wedgeScan('B-99999'));
      expect(startSessionMock).toHaveBeenCalledWith('B-99999', 'OP-01');
      expect((await screen.findByRole('alert')).textContent).toBe('Batch not found');
      expect(onStarted).not.toHaveBeenCalled();
    });

    it('scans are ignored while another dialog has the screen', async () => {
      renderQueue(false);
      await screen.findByText('B-24187');
      act(() => wedgeScan('B-24187'));
      expect(startSessionMock).not.toHaveBeenCalled();
    });
  });

  describe('queue failures (AC6)', () => {
    it('OrgaTEX unavailable → "OrgaTEX unavailable" with Retry, and no rows', async () => {
      getQueueMock.mockRejectedValue(refuse(503, 'ORGATEX_UNAVAILABLE'));
      renderQueue();
      expect((await screen.findByRole('alert')).textContent).toBe('OrgaTEX unavailable');
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.queryByText(/Queue received/)).toBeNull();
    });

    it('Retry loads again and shows the rows once OrgaTEX is back', async () => {
      getQueueMock.mockRejectedValueOnce(refuse(503, 'ORGATEX_UNAVAILABLE'));
      renderQueue();
      fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
      expect(screen.getByText('Loading the batch queue…')).toBeTruthy();
      expect(await screen.findByText('B-24187')).toBeTruthy();
      expect(getQueueMock).toHaveBeenCalledTimes(2);
    });

    it('the station server unreachable → "Station server not reachable" with Retry', async () => {
      getQueueMock.mockRejectedValue(refuse(0, 'NETWORK_UNREACHABLE'));
      renderQueue();
      expect((await screen.findByRole('alert')).textContent).toBe('Station server not reachable');
    });

    it('any other failure shows its code', async () => {
      getQueueMock.mockRejectedValue(new Error('boom'));
      renderQueue();
      expect((await screen.findByRole('alert')).textContent).toBe(
        'The batch queue could not be loaded (UNKNOWN).',
      );
    });

    it('a queue answer arriving after the screen closed is ignored', async () => {
      let resolve: (q: StationQueue) => void = () => undefined;
      getQueueMock.mockReturnValue(new Promise((r) => (resolve = r)));
      const { onStationId } = renderQueue();
      cleanup();
      await act(() => Promise.resolve().then(() => resolve(QUEUE)));
      expect(onStationId).not.toHaveBeenCalled();
    });
  });

  describe('a batch whose write-back is still PENDING (bolt 016, story 006/006 edge case)', () => {
    const weighed = (details?: unknown) =>
      new ApiError(409, 'BATCH_ALREADY_WEIGHED', 'Batch already weighed', details);

    it('is reopened: the session behind the 409 is handed over, so V3 shows it with Retry', async () => {
      const pending = completeSession(WRITE_BACK_PENDING);
      startSessionMock.mockRejectedValue(
        weighed({ batchId: 'B-24187', sessionId: pending.sessionId }),
      );
      getSessionMock.mockResolvedValue(pending);
      const { onStarted } = renderQueue();
      await screen.findByText('B-24187');
      fireEvent.click(row('B-24187'));
      await vi.waitFor(() => expect(onStarted).toHaveBeenCalledWith(pending));
      expect(getSessionMock).toHaveBeenCalledWith(pending.sessionId);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it.each([
      ['its write-back is CONFIRMED', () => getSessionMock.mockResolvedValue(completeSession())],
      ['the session cannot be read', () => getSessionMock.mockRejectedValue(new Error('down'))],
    ])('keeps "Batch already weighed" when %s', async (_case, arrange) => {
      startSessionMock.mockRejectedValue(weighed({ sessionId: SESSION.sessionId }));
      arrange();
      const { onStarted } = renderQueue();
      await screen.findByText('B-24187');
      fireEvent.click(row('B-24187'));
      expect((await screen.findByRole('alert')).textContent).toContain('Batch already weighed');
      expect(onStarted).not.toHaveBeenCalled();
    });

    it('a 409 without a session id does not read anything', async () => {
      startSessionMock.mockRejectedValue(weighed());
      renderQueue();
      await screen.findByText('B-24187');
      fireEvent.click(row('B-24187'));
      expect((await screen.findByRole('alert')).textContent).toContain('Batch already weighed');
      expect(getSessionMock).not.toHaveBeenCalled();
    });
  });
});
