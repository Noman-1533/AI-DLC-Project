import { ApiProperty } from '@nestjs/swagger';

export class TicketBarcodeDto {
  @ApiProperty({ example: 'CODE128' }) symbology: 'CODE128';
  @ApiProperty({ example: 'B-24187' }) data: string;
  @ApiProperty({ description: 'The Code 128 symbol as SVG, for the on-screen preview' })
  svg: string;
}

export class TicketPrintedDto {
  @ApiProperty({ example: 1, description: 'Successful prints so far; the next one is a reprint' })
  count: number;
  @ApiProperty({ type: String, nullable: true, example: 'TKT-000001' }) lastTicketId: string | null;
  @ApiProperty({ type: String, nullable: true }) lastPrintedAt: string | null;
}

export class TicketDto {
  @ApiProperty() sessionId: string;
  @ApiProperty({ example: 'B-24187' }) batchId: string;
  @ApiProperty({ example: 'FCI DYEING — WEIGHING TICKET' }) header: string;
  @ApiProperty({
    type: [String],
    description: 'The ticket text, 32 columns, composed from the stored records only',
    example: ['--------------------------------', 'BATCH   B-24187'],
  })
  lines: string[];
  @ApiProperty({ type: TicketBarcodeDto }) barcode: TicketBarcodeDto;
  @ApiProperty({ type: TicketPrintedDto }) printed: TicketPrintedDto;
}

export class PrintResultDto {
  @ApiProperty({ example: 'TKT-000001' }) ticketId: string;
  @ApiProperty() receivedAt: string;
  @ApiProperty({ description: 'true from the second successful print on (story 003)' })
  reprint: boolean;
  @ApiProperty({ description: 'The printer’s rendered preview of what it printed' })
  content: string;
  @ApiProperty({ type: TicketDto }) ticket: TicketDto;
}

/** The two ticket routes take no input but the session id (story 001 AC3): any field → 400. */
export class NoInputDto {}
