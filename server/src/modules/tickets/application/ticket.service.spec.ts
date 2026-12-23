import { DomainError } from '../../../shared/errors/domain-error';
import type { AppConfig } from '../../../shared/config/app-config';
import type {
  AuditEventRepository,
  TicketPrintOutcome,
} from '../../weighing/infrastructure/audit-event.repository';
import type {
  SessionRepository,
  StoredSession,
} from '../../weighing/infrastructure/session.repository';
import type { WeighingRecordRepository } from '../../weighing/infrastructure/weighing-record.repository';
import type { ShortNameRepository } from '../infrastructure/short-name.repository';
import { TicketService } from './ticket.service';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const NOW = Date.parse('2026-12-23T05:00:00Z');

function setup(options: { status?: 'ACTIVE' | 'COMPLETE'; priorPrints?: number } = {}) {
  const session = {
    sessionId: SESSION_ID,
    batchId: 'B-1',
    operatorId: 'OP-01',
    status: options.status ?? 'COMPLETE',
    batch: { orderNo: 'SO-1', machine: 'M-1', shade: 'S' },
    startedAt: new Date(NOW - 60_000),
    completedAt: options.status === 'ACTIVE' ? null : new Date(NOW - 1_000),
    components: [{ seq: 1, uom: 'g', state: 'CONFIRMED' }],
    writeBack: null,
  } as unknown as StoredSession;
  const records = [
    {
      seq: 1,
      dyestuffCode: 'D-1',
      name: 'Remazol Yellow RGB',
      targetMg: 94_000,
      actualMg: 94_200,
      result: 'IN_TOLERANCE',
      supervisorId: null,
      operator: { operatorId: 'OP-01', name: 'R. Karim' },
    },
  ];
  const recorded: TicketPrintOutcome<unknown>[] = [];
  const events = {
    listTicketPrints: jest.fn().mockResolvedValue([]),
    withTicketLock: jest.fn(
      async (_id: string, print: (prior: number) => Promise<TicketPrintOutcome<unknown>>) => {
        const outcome = await print(options.priorPrints ?? 0);
        recorded.push(outcome);
        return outcome.result;
      },
    ),
  };
  const printer = {
    printTicket: jest.fn().mockResolvedValue({
      ticketId: 'TKT-000009',
      batchId: 'B-1',
      receivedAt: '2026-12-23T05:00:00.100Z',
      content: 'printed',
    }),
    getStatus: jest.fn(),
  };
  const service = new TicketService(
    { findById: jest.fn().mockResolvedValue(session) } as unknown as SessionRepository,
    {
      findBySessionWithPeople: jest.fn().mockResolvedValue(records),
    } as unknown as WeighingRecordRepository,
    events as unknown as AuditEventRepository,
    { forCodes: jest.fn().mockResolvedValue(new Map()) } as unknown as ShortNameRepository,
    { ticketHeader: 'HEADER' } as AppConfig,
    printer,
    { now: () => NOW },
  );
  return { service, printer, events, recorded };
}

describe('TicketService (bolt 015)', () => {
  it('the first successful print records TICKET with the ticket id', async () => {
    const { service, printer, recorded } = setup();
    const result = await service.print(SESSION_ID);
    expect(result).toMatchObject({ ticketId: 'TKT-000009', reprint: false, content: 'printed' });
    expect(printer.printTicket).toHaveBeenCalledWith({
      batchId: 'B-1',
      header: 'HEADER',
      lines: expect.arrayContaining(['Yellow RGB     94.0    94.2 g', 'ALL WITHIN TOLERANCE']),
      barcode: { symbology: 'CODE128', data: 'B-1' },
    });
    expect(recorded[0].event).toEqual({
      type: 'TICKET',
      operatorId: 'OP-01',
      payload: { ticketId: 'TKT-000009', reprint: false },
    });
    expect(recorded[0].at).toEqual(new Date(NOW));
  });

  it('after a successful print, the next is a reprint: REPRINT line and TICKET_REPRINT', async () => {
    const { service, printer, recorded } = setup({ priorPrints: 1 });
    const result = await service.print(SESSION_ID);
    expect(result.reprint).toBe(true);
    const sent = printer.printTicket.mock.calls[0][0] as { lines: string[] };
    expect(sent.lines[0]).toMatch(/^\*\*\* REPRINT /);
    expect(result.ticket.lines).toEqual(sent.lines);
    expect(result.ticket.printed).toEqual({
      count: 2,
      lastTicketId: 'TKT-000009',
      lastPrintedAt: new Date(NOW).toISOString(),
    });
    expect(recorded[0].event).toMatchObject({
      type: 'TICKET_REPRINT',
      payload: { ticketId: 'TKT-000009', reprintedAt: new Date(NOW).toISOString() },
    });
  });

  it.each([
    new DomainError('PRINTER_UNAVAILABLE', 'down'),
    new DomainError('VALIDATION_FAILED', 'rejected'),
    new Error('unexpected'),
  ])('a failed print (%s) is passed through and records nothing', async (error) => {
    const { service, printer, recorded } = setup();
    printer.printTicket.mockRejectedValue(error);
    await expect(service.print(SESSION_ID)).rejects.toBe(error);
    expect(recorded).toEqual([]);
  });

  it('compose: the last print from the TICKET events; an unreadable ticket id → null', async () => {
    const { service, events } = setup();
    events.listTicketPrints.mockResolvedValue([
      { type: 'TICKET', at: new Date(NOW), payload: { ticketId: 'TKT-1' } },
      { type: 'TICKET_REPRINT', at: new Date(NOW + 5), payload: null },
    ]);
    const view = await service.compose(SESSION_ID);
    expect(view.printed).toEqual({
      count: 2,
      lastTicketId: null,
      lastPrintedAt: new Date(NOW + 5).toISOString(),
    });
    expect(view.lines[0]).toBe('-'.repeat(32));
  });

  it('an ACTIVE session → BATCH_INCOMPLETE before anything is printed', async () => {
    const { service, printer } = setup({ status: 'ACTIVE' });
    await expect(service.print(SESSION_ID)).rejects.toMatchObject({ code: 'BATCH_INCOMPLETE' });
    expect(printer.printTicket).not.toHaveBeenCalled();
  });
});
