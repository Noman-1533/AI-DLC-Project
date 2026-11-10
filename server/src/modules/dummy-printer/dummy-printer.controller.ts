import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PrinterStatusDto, PrintResultDto, TicketDto } from './dto/printer.dto';
import { DummyPrinterService } from './dummy-printer.service';

/**
 * Dummy Printer - TRAINING SUBSTITUTE for the ticket printer (DB-5, A-04).
 * WeighingMS code must reach it only through PRINTER_GATEWAY (SC-1).
 */
@ApiTags('Dummy Printer (training)')
@Controller()
export class DummyPrinterController {
  constructor(private readonly service: DummyPrinterService) {}

  @Post('tickets')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Print a ticket',
    description:
      'Stores the print job and returns the ticket id and the rendered preview. ' +
      'Every call is a new job.',
  })
  @ApiCreatedResponse({ type: PrintResultDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED (invalid ticket)' })
  @ApiServiceUnavailableResponse({ description: 'PRINTER_UNAVAILABLE (printer fault)' })
  print(@Body() body: TicketDto): PrintResultDto {
    return this.service.print(body);
  }

  @Get('printer/status')
  @ApiOperation({ summary: 'Printer status (online/offline)' })
  @ApiOkResponse({ type: PrinterStatusDto })
  getStatus(): PrinterStatusDto {
    return this.service.getStatus();
  }
}
