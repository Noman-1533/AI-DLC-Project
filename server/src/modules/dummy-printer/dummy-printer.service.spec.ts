import { TicketDto } from './dto/printer.dto';
import { DummyPrinterService } from './dummy-printer.service';

describe('DummyPrinterService', () => {
  const ticket = (): TicketDto => ({
    batchId: 'B-24187',
    header: 'FCI DYEING — WEIGHING TICKET',
    lines: ['Batch    B-24187'],
    barcode: { symbology: 'CODE128', data: 'B-24187' },
  });

  it('keeps its own copy of the ticket: later changes by the caller do not alter the evidence', () => {
    const service = new DummyPrinterService({ now: () => Date.parse('2026-11-06T10:45:00Z') });
    const sent = ticket();
    service.print(sent);
    sent.lines.push('changed');
    sent.barcode.data = 'X';
    sent.header = 'changed';

    expect(service.listJobs().items[0].ticket).toEqual(ticket());
  });

  it('a failed print under the fault does not use up a ticket id', () => {
    const service = new DummyPrinterService({ now: () => 0 });
    service.setFault(true);
    expect(() => service.print(ticket())).toThrow('Printer is unavailable');
    service.setFault(false);
    expect(service.print(ticket()).ticketId).toBe('TKT-000001');
  });
});
