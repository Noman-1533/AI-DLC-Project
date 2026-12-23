import { Module } from '@nestjs/common';
import { PrinterGatewayModule } from '../printer-gateway/printer-gateway.module';
import { WeighingModule } from '../weighing/weighing.module';
import { TicketService } from './application/ticket.service';
import { ShortNameRepository } from './infrastructure/short-name.repository';
import { TicketsController } from './tickets.controller';

/**
 * Ticket & Printing (unit 005): composes the weighing ticket from a completed session and prints
 * it through PRINTER_GATEWAY. Reads the weighing context through its exported repositories only;
 * never the printer dummy.
 */
@Module({
  imports: [WeighingModule, PrinterGatewayModule],
  controllers: [TicketsController],
  providers: [TicketService, ShortNameRepository],
})
export class TicketsModule {}
