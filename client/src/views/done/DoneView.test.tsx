import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPLETION_CONFIRMED,
  COMPLETION_PENDING,
  completeSession,
  TICKET,
  WRITE_BACK_CONFIRMED,
  WRITE_BACK_PENDING,
} from '../../__fixtures__/station';
import type { CompletionView, PrintResult, TicketView } from '../../api/types';
import { hhmmss } from '../../format';

vi.mock('../../api/station', () => ({
  getSummary: vi.fn(),
  getTicket: vi.fn(),
  printTicket: vi.fn(),
  retryWriteBack: vi.fn(),
}));
const station = await import('../../api/station');
const { ApiError } = await import('../../api/http');
const { DoneView } = await import('./DoneView');
const getSummary = vi.mocked(station.getSummary);
const getTicket = vi.mocked(station.getTicket);
const printTicket = vi.mocked(station.printTicket);
const retryWriteBack = vi.mocked(station.retryWriteBack);

const key = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (k: string) => fireEvent.keyDown(window, { key: k });
/** The value cell of a summary row. */
const value = (label: string) =>
  screen.getByText(label).closest('.r')!.querySelector('.v, .wb')!.textContent;

const printed = (ticketId: string, reprint: boolean, count: number): PrintResult => ({
  ticketId,
  receivedAt: '2026-08-04T07:49:00.000Z',
  reprint,
  content: '…',
  ticket: {
    ...TICKET,
    lines: reprint ? ['*** REPRINT 2026-08-04 07:50 ***', ...TICKET.lines] : TICKET.lines,
    printed: { count, lastTicketId: ticketId, lastPrintedAt: '2026-08-04T07:49:00.000Z' },
  },
});

function renderDone(completion: CompletionView | null = COMPLETION_CONFIRMED) {
  const onNext = vi.fn();
  const session = completeSession(completion?.writeBack ?? WRITE_BACK_CONFIRMED);
  render(<DoneView session={session} completion={completion} onNext={onNext} />);
  return { onNext };
}

describe('DoneView: V3 Confirm & print (story 006/006, Workbook Steps 26-27)', () => {
  beforeEach(() => {
    for (const m of [getSummary, getTicket, printTicket, retryWriteBack]) m.mockReset();
    getTicket.mockResolvedValue(TICKET);
    getSummary.mockResolvedValue(COMPLETION_CONFIRMED);
  });
  afterEach(cleanup);

  describe('summary (AC1)', () => {
    it('shows the B-24187 summary from the confirm answer, without asking the server again', async () => {
      renderDone();
      expect(screen.getByText('Batch B-24187 weighed')).toBeTruthy();
      expect(value('Components weighed')).toBe('5 of 5');
      expect(value('All within tolerance')).toBe('YES');
      expect(screen.getByText('YES').className).toBe('v good');
      expect(value('Total dispensed')).toBe('35.322 kg');
      expect(value('Elapsed')).toBe('6 min 41 s');
      expect(value('Operator')).toBe('R. Karim');
      await screen.findByLabelText('Ticket preview');
      expect(getSummary).not.toHaveBeenCalled();
    });

    it('an overridden batch → "All within tolerance: NO"', () => {
      renderDone({
        ...COMPLETION_CONFIRMED,
        summary: { ...COMPLETION_CONFIRMED.summary, allWithinTolerance: false },
      });
      expect(value('All within tolerance')).toBe('NO');
      expect(screen.getByText('NO').className).toBe('v');
    });

    it('without a completion (reopened or reloaded) it reads the summary route', async () => {
      renderDone(null);
      expect(screen.getByRole('status').textContent).toBe('Loading the batch summary…');
      await screen.findByText('5 of 5');
      expect(getSummary).toHaveBeenCalledWith(COMPLETION_CONFIRMED.sessionId);
    });

    it('a summary that cannot be read → its code, Try again, and Next batch still works', async () => {
      getSummary.mockRejectedValueOnce(new ApiError(503, 'NETWORK_UNREACHABLE', 'x'));
      const { onNext } = renderDone(null);
      expect((await screen.findByRole('alert')).textContent).toBe(
        'The summary could not be loaded (NETWORK_UNREACHABLE).',
      );
      fireEvent.click(key(/Try again/));
      await screen.findByText('5 of 5');
      fireEvent.click(key(/Next batch/));
      expect(onNext).toHaveBeenCalledTimes(1);
    });
  });

  describe('Written to OrgaTEX (AC2, AC3)', () => {
    it('CONFIRMED → "CONFIRMED hh:mm:ss" with the server time and the prototype note', () => {
      renderDone();
      const time = hhmmss(new Date(WRITE_BACK_CONFIRMED.confirmedAt!));
      expect(value('Written to OrgaTEX')).toBe(`CONFIRMED ${time}`);
      expect(
        screen.getByText(
          'Actual consumption posted against the batch. Container released for transport to JET-04.',
        ),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    });

    it('PENDING → "PENDING · OrgaTEX unavailable" with Retry; Retry → CONFIRMED', async () => {
      retryWriteBack.mockResolvedValue(WRITE_BACK_CONFIRMED);
      renderDone(COMPLETION_PENDING);
      expect(screen.getByText('PENDING · OrgaTEX unavailable')).toBeTruthy();
      expect(screen.getByText(/Consumption not yet posted to OrgaTEX/)).toBeTruthy();
      fireEvent.click(key(/^Retry$/));
      await waitFor(() =>
        expect(value('Written to OrgaTEX')).toBe(
          `CONFIRMED ${hhmmss(new Date(WRITE_BACK_CONFIRMED.confirmedAt!))}`,
        ),
      );
      expect(retryWriteBack).toHaveBeenCalledWith(COMPLETION_PENDING.sessionId);
      expect(screen.getByText(/Container released for transport to JET-04/)).toBeTruthy();
    });

    it('a Retry that fails again stays PENDING; a PENDING with no reason shows just PENDING', async () => {
      retryWriteBack.mockResolvedValue({ ...WRITE_BACK_PENDING, attempts: 2, lastErrorCode: null });
      renderDone(COMPLETION_PENDING);
      fireEvent.click(key(/^Retry$/));
      await waitFor(() => expect(retryWriteBack).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByText('PENDING')).toBeTruthy());
    });

    it('an unknown error code is shown as sent; a Retry call that fails shows its code', async () => {
      retryWriteBack.mockRejectedValue(new ApiError(503, 'NETWORK_UNREACHABLE', 'x'));
      renderDone({
        ...COMPLETION_PENDING,
        writeBack: { ...WRITE_BACK_PENDING, lastErrorCode: 'ORGATEX_REFUSED' },
      });
      expect(screen.getByText('PENDING · ORGATEX_REFUSED')).toBeTruthy();
      fireEvent.click(key(/^Retry$/));
      expect((await screen.findByRole('alert')).textContent).toBe(
        'Retry failed (NETWORK_UNREACHABLE)',
      );
    });
  });

  describe('ticket preview (AC4)', () => {
    it('renders the composed lines, the rules as dashed lines and the server barcode as an image', async () => {
      renderDone();
      const preview = await screen.findByLabelText('Ticket preview');
      expect(within(preview).getByText('FCI DYEING — WEIGHING TICKET')).toBeTruthy();
      // Every non-rule line exactly as composed (the 32 columns keep their spaces).
      expect([...preview.querySelectorAll('.ln')].map((l) => l.textContent)).toEqual(
        TICKET.lines.filter((l) => !/^-+$/.test(l)),
      );
      expect(preview.querySelectorAll('hr')).toHaveLength(3);
      const img = within(preview).getByRole<HTMLImageElement>('img', {
        name: 'Code 128 barcode of B-24187',
      });
      expect(decodeURIComponent(img.src.split(',')[1])).toBe(TICKET.barcode.svg);
      expect(img.src.startsWith('data:image/svg+xml')).toBe(true);
      expect(within(preview).getByText('B-24187')).toBeTruthy();
    });

    it('a ticket that cannot be composed → its code; Print stays disabled', async () => {
      getTicket.mockRejectedValue(new ApiError(409, 'BATCH_INCOMPLETE', 'x'));
      renderDone();
      expect((await screen.findByRole('alert')).textContent).toBe(
        'The ticket could not be composed (BATCH_INCOMPLETE).',
      );
      expect(key(/Print ticket/).disabled).toBe(true);
    });
  });

  describe('Print ticket (F1) and Next batch (F3) (AC5, AC6)', () => {
    it('F1 prints: "Ticket printed · TKT-000001", the preview shows the printed ticket, the key becomes Reprint', async () => {
      printTicket.mockResolvedValue(printed('TKT-000001', false, 1));
      renderDone();
      await screen.findByLabelText('Ticket preview');
      press('F1');
      expect((await screen.findByRole('status')).textContent).toBe('Ticket printed · TKT-000001');
      expect(printTicket).toHaveBeenCalledWith(COMPLETION_CONFIRMED.sessionId);
      expect(key(/Reprint ticket/)).toBeTruthy();
    });

    it('a reprint: "Ticket reprinted", and the preview shows the REPRINT line', async () => {
      getTicket.mockResolvedValue({ ...TICKET, printed: { ...TICKET.printed, count: 1 } });
      printTicket.mockResolvedValue(printed('TKT-000002', true, 2));
      renderDone();
      fireEvent.click(await screen.findByRole('button', { name: /Reprint ticket/ }));
      expect((await screen.findByRole('status')).textContent).toBe('Ticket reprinted · TKT-000002');
      expect(screen.getByText('*** REPRINT 2026-08-04 07:50 ***')).toBeTruthy();
    });

    it('printer unavailable → "Printer unavailable" and Retry print; the retry prints', async () => {
      printTicket
        .mockRejectedValueOnce(new ApiError(503, 'PRINTER_UNAVAILABLE', 'x'))
        .mockResolvedValueOnce(printed('TKT-000001', false, 1));
      renderDone();
      await screen.findByLabelText('Ticket preview');
      fireEvent.click(key(/Print ticket/));
      expect((await screen.findByRole('alert')).textContent).toBe(
        'Printer unavailable — the batch stays complete. Retry print (F1).',
      );
      expect(value('Written to OrgaTEX')).toMatch(/^CONFIRMED/);
      fireEvent.click(key(/Retry print/));
      expect((await screen.findByRole('status')).textContent).toBe('Ticket printed · TKT-000001');
    });

    it('any other print failure shows its code', async () => {
      printTicket.mockRejectedValue(new Error('boom'));
      renderDone();
      await screen.findByLabelText('Ticket preview');
      fireEvent.click(key(/Print ticket/));
      expect((await screen.findByRole('alert')).textContent).toBe('Print failed (UNKNOWN)');
    });

    it('while a print runs both keys are disabled and F1 is ignored; F3 still works', async () => {
      let finish!: (r: PrintResult) => void;
      printTicket.mockReturnValue(new Promise((r) => (finish = r)));
      retryWriteBack.mockResolvedValue(WRITE_BACK_CONFIRMED);
      const { onNext } = renderDone(COMPLETION_PENDING);
      await screen.findByLabelText('Ticket preview');
      press('F1');
      await waitFor(() => expect(key(/Print ticket/).disabled).toBe(true));
      expect(key(/^Retry$/).disabled).toBe(true);
      press('F1');
      expect(printTicket).toHaveBeenCalledTimes(1);
      press('F3');
      expect(onNext).toHaveBeenCalledTimes(1);
      await act(async () => {
        finish(printed('TKT-000001', false, 1));
        await Promise.resolve();
      });
      expect(key(/Reprint ticket/).disabled).toBe(false);
    });

    it('Next batch by touch', async () => {
      const { onNext } = renderDone();
      fireEvent.click(key(/Next batch/));
      expect(onNext).toHaveBeenCalledTimes(1);
      await screen.findByLabelText('Ticket preview');
    });

    it('a ticket answer arriving after the screen closed is ignored', async () => {
      let resolve!: (t: TicketView) => void;
      getTicket.mockReturnValue(new Promise((r) => (resolve = r)));
      renderDone();
      cleanup();
      await act(async () => {
        resolve(TICKET);
        await Promise.resolve();
      });
      expect(screen.queryByLabelText('Ticket preview')).toBeNull();
    });
  });
});
