import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import { PRINTER_GATEWAY, type PrinterGateway } from '../../printer-gateway/printer.gateway';
import { AuditEventRepository } from '../../weighing/infrastructure/audit-event.repository';
import { SessionRepository } from '../../weighing/infrastructure/session.repository';
import { WeighingRecordRepository } from '../../weighing/infrastructure/weighing-record.repository';
import { BARCODE_SYMBOLOGY, barcodeSvg } from '../domain/barcode';
import { ticketLines, type TicketInput } from '../domain/ticket-layout';
import { ShortNameRepository } from '../infrastructure/short-name.repository';

export interface TicketView {
  sessionId: string;
  batchId: string;
  header: string;
  lines: string[];
  barcode: { symbology: 'CODE128'; data: string; svg: string };
  /** Successful prints so far: the next one is a reprint when count > 0 (story 003). */
  printed: { count: number; lastTicketId: string | null; lastPrintedAt: string | null };
}

export interface PrintView {
  ticketId: string;
  receivedAt: string;
  reprint: boolean;
  /** The printer's rendered preview of what it printed. */
  content: string;
  ticket: TicketView;
}

/**
 * The weighing ticket (unit 005: stories 001 and 003, and story 002's TICKET event; plan
 * decisions 1-9). The ticket is composed only from the COMPLETE session's snapshot, its records,
 * the short names and the configured header; printing goes through PRINTER_GATEWAY. A printer
 * failure changes nothing: no event, the batch stays complete (D-13).
 */
@Injectable()
export class TicketService {
  private readonly logger = new Logger(TicketService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly records: WeighingRecordRepository,
    private readonly events: AuditEventRepository,
    private readonly shortNames: ShortNameRepository,
    private readonly config: AppConfig,
    @Inject(PRINTER_GATEWAY) private readonly printer: PrinterGateway,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Story 001: the ticket as the next print would be, minus the reprint line. */
  async compose(sessionId: string): Promise<TicketView> {
    const { input } = await this.load(sessionId);
    const prints = await this.events.listTicketPrints(sessionId);
    const last = prints.at(-1);
    return this.view(sessionId, input, {
      count: prints.length,
      lastTicketId: last ? ticketIdOf(last.payload) : null,
      lastPrintedAt: last ? last.at.toISOString() : null,
    });
  }

  /**
   * Prints through PRINTER_GATEWAY. The first successful print writes TICKET; later ones are
   * reprints (REPRINT line, TICKET_REPRINT). Serialised per session (plan decision 8).
   */
  async print(sessionId: string): Promise<PrintView> {
    const { input, operatorId } = await this.load(sessionId);
    try {
      return await this.events.withTicketLock(sessionId, async (priorPrints) => {
        const reprint = priorPrints > 0;
        const at = new Date(this.clock.now());
        const printed = { ...input, reprintedAt: reprint ? at : null };
        const lines = ticketLines(printed);
        const receipt = await this.printer.printTicket({
          batchId: input.batchId,
          header: this.config.ticketHeader,
          lines,
          barcode: { symbology: BARCODE_SYMBOLOGY, data: input.batchId },
        });
        const count = priorPrints + 1;
        return {
          result: {
            ticketId: receipt.ticketId,
            receivedAt: receipt.receivedAt,
            reprint,
            content: receipt.content,
            ticket: this.view(sessionId, printed, {
              count,
              lastTicketId: receipt.ticketId,
              lastPrintedAt: at.toISOString(),
            }),
          },
          event: {
            type: reprint ? 'TICKET_REPRINT' : 'TICKET',
            operatorId,
            payload: reprint
              ? { ticketId: receipt.ticketId, reprintedAt: at.toISOString() }
              : { ticketId: receipt.ticketId, reprint: false },
          },
          at,
        };
      });
    } catch (error) {
      if (error instanceof DomainError) {
        this.logger.warn(`Ticket print for ${input.batchId} failed: ${error.code}`);
      }
      throw error;
    }
  }

  private async load(sessionId: string): Promise<{ input: TicketInput; operatorId: string }> {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new DomainError('SESSION_NOT_FOUND', 'Session not found', { sessionId });
    if (session.status !== 'COMPLETE' || !session.completedAt) {
      throw new DomainError('BATCH_INCOMPLETE', 'The batch is not complete', {
        sessionId,
        confirmed: session.components.filter((c) => c.state === 'CONFIRMED').length,
        componentCount: session.components.length,
      });
    }
    const records = await this.records.findBySessionWithPeople(sessionId);
    const units = new Map(session.components.map((c) => [c.seq, c.uom]));
    const input: TicketInput = {
      batchId: session.batchId,
      orderNo: session.batch.orderNo,
      machine: session.batch.machine,
      shade: session.batch.shade,
      completedAt: session.completedAt,
      operators: records.map((r) => r.operator.name),
      components: records.map((r) => ({
        seq: r.seq,
        dyestuffCode: r.dyestuffCode,
        name: r.name,
        uom: units.get(r.seq) ?? 'g',
        targetMg: r.targetMg,
        actualMg: r.actualMg,
        result: r.result,
        supervisorId: r.supervisorId,
      })),
      shortNames: await this.shortNames.forCodes(records.map((r) => r.dyestuffCode)),
    };
    return { input, operatorId: session.operatorId };
  }

  private view(sessionId: string, input: TicketInput, printed: TicketView['printed']): TicketView {
    return {
      sessionId,
      batchId: input.batchId,
      header: this.config.ticketHeader,
      lines: ticketLines(input),
      barcode: {
        symbology: BARCODE_SYMBOLOGY,
        data: input.batchId,
        svg: barcodeSvg(input.batchId),
      },
      printed,
    };
  }
}

function ticketIdOf(payload: unknown): string | null {
  const id = (payload as { ticketId?: unknown } | null)?.ticketId;
  return typeof id === 'string' ? id : null;
}
