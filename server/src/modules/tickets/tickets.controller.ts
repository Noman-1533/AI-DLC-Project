import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { TicketService } from './application/ticket.service';
import { NoInputDto, PrintResultDto, TicketDto } from './dto/ticket.dto';

@ApiTags('Station: ticket')
@Controller('station/sessions/:sessionId/ticket')
export class TicketsController {
  constructor(private readonly tickets: TicketService) {}

  @Get()
  @ApiOperation({
    summary: 'The weighing ticket of a completed batch (story 005/001, FR-18)',
    description:
      'Composed from the stored records, the session snapshot and the configured header only; ' +
      'the barcode is a real Code 128 of the batch id (SVG for the preview).',
  })
  @ApiOkResponse({ type: TicketDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  @ApiConflictResponse({ description: 'BATCH_INCOMPLETE' })
  compose(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Query() _query: NoInputDto,
  ): Promise<TicketDto> {
    return this.tickets.compose(sessionId);
  }

  @Post('print')
  @ApiOperation({
    summary: 'Print the ticket through the printer gateway (F1; stories 005/002, 005/003)',
    description:
      'The first successful print writes TICKET; later ones are marked REPRINT with their time ' +
      'and write TICKET_REPRINT. A printer failure is 503 and changes nothing: the batch stays ' +
      'complete (D-13). Retry is the same call.',
  })
  @ApiCreatedResponse({ type: PrintResultDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  @ApiConflictResponse({ description: 'BATCH_INCOMPLETE' })
  @ApiServiceUnavailableResponse({ description: 'PRINTER_UNAVAILABLE' })
  print(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() _body: NoInputDto,
    @Query() _query: NoInputDto,
  ): Promise<PrintResultDto> {
    return this.tickets.print(sessionId);
  }
}
