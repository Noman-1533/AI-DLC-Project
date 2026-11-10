import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/clock/clock';
import { DomainError } from '../../shared/errors/domain-error';
import {
  PrinterFaultStateDto,
  PrinterStatusDto,
  PrintJobDto,
  PrintJobListDto,
  PrintResultDto,
  TicketDto,
} from './dto/printer.dto';
import { renderTicket } from './ticket-render';

/**
 * Dummy Printer (DB-5): stores every ticket it accepts as a print job and returns the rendered
 * preview. It knows nothing about batches or weighing records beyond the batch id it is given, so
 * a printer failure cannot affect a batch (D-13). In-memory (plan decision 5); cleared by the
 * training reset.
 */
@Injectable()
export class DummyPrinterService {
  private unavailable = false;
  private jobs: PrintJobDto[] = [];
  private sequence = 0;

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  getStatus(): PrinterStatusDto {
    return { online: !this.unavailable };
  }

  /** Every accepted ticket is a new job: printing twice makes two jobs (story edge case). */
  print(ticket: TicketDto): PrintResultDto {
    if (this.unavailable) {
      throw new DomainError('PRINTER_UNAVAILABLE', 'Printer is unavailable', {
        reason: 'unavailable',
      });
    }
    this.sequence += 1;
    const result: PrintResultDto = {
      ticketId: `TKT-${String(this.sequence).padStart(6, '0')}`,
      batchId: ticket.batchId,
      receivedAt: new Date(this.clock.now()).toISOString(),
      content: renderTicket(ticket),
    };
    const stored: TicketDto = {
      batchId: ticket.batchId,
      header: ticket.header,
      lines: [...ticket.lines],
      barcode: { symbology: ticket.barcode.symbology, data: ticket.barcode.data },
    };
    this.jobs.push({ ...result, ticket: stored });
    return result;
  }

  listJobs(): PrintJobListDto {
    return { items: [...this.jobs] };
  }

  getFault(): PrinterFaultStateDto {
    return { unavailable: this.unavailable };
  }

  setFault(unavailable: boolean): PrinterFaultStateDto {
    this.unavailable = unavailable;
    return this.getFault();
  }

  /** Training reset: online, no jobs, ticket ids start again at TKT-000001. */
  reset(): void {
    this.unavailable = false;
    this.jobs = [];
    this.sequence = 0;
  }
}
