import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';

/** Plan decision 2: training limits (the requirements give none). No control characters anywhere. */
export const TICKET_BATCH_ID_PATTERN = /^[^\p{Cc}]{1,64}$/u;
export const TICKET_HEADER_PATTERN = /^[^\p{Cc}]{1,80}$/u;
export const TICKET_LINE_PATTERN = /^[^\p{Cc}]{0,80}$/u;
export const TICKET_MAX_LINES = 100;
/** Code 128 encodes ASCII; printable characters only. */
export const BARCODE_DATA_PATTERN = /^[\x20-\x7E]{1,64}$/;

export class TicketBarcodeDto {
  @ApiProperty({ example: 'CODE128', enum: ['CODE128'] })
  @IsIn(['CODE128'], { message: 'symbology must be CODE128' })
  symbology: 'CODE128';

  @ApiProperty({ example: 'B-24187', description: '1-64 printable ASCII characters' })
  @IsString()
  @Matches(BARCODE_DATA_PATTERN, { message: 'data must be 1-64 printable ASCII characters' })
  data: string;
}

/**
 * A print-ready ticket (plan decision 1). Composing it from the weighing records is story 005/001
 * (bolt 015); the printer only lays out what it is given.
 */
export class TicketDto {
  @ApiProperty({ example: 'B-24187', description: '1-64 characters' })
  @IsString()
  @Matches(TICKET_BATCH_ID_PATTERN, {
    message: 'batchId must be 1-64 characters with no control characters',
  })
  batchId: string;

  @ApiProperty({ example: 'FCI DYEING — WEIGHING TICKET', description: '1-80 characters' })
  @IsString()
  @Matches(TICKET_HEADER_PATTERN, {
    message: 'header must be 1-80 characters with no control characters',
  })
  header: string;

  @ApiProperty({
    type: [String],
    example: ['Batch    B-24187', 'Order    SO-9931', '', 'ALL WITHIN TOLERANCE'],
    description: `1-${TICKET_MAX_LINES} lines of 0-80 characters; an empty string is a blank line`,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TICKET_MAX_LINES)
  @IsString({ each: true })
  @Matches(TICKET_LINE_PATTERN, {
    each: true,
    message: 'each line must be 0-80 characters with no control characters',
  })
  lines: string[];

  @ApiProperty({ type: TicketBarcodeDto })
  @IsObject()
  @ValidateNested()
  @Type(() => TicketBarcodeDto)
  barcode: TicketBarcodeDto;
}

/** `201` answer of `POST /api/tickets` (DB-5). */
export class PrintResultDto {
  @ApiProperty({ example: 'TKT-000001' })
  ticketId: string;

  @ApiProperty({ example: 'B-24187' })
  batchId: string;

  @ApiProperty({ format: 'date-time', example: '2026-11-06T10:45:00.000Z' })
  receivedAt: string;

  @ApiProperty({
    example: 'FCI DYEING — WEIGHING TICKET\nBatch    B-24187\n[CODE 128: B-24187]\nB-24187',
    description: 'Rendered plain-text preview: header, lines, barcode marker, barcode text',
  })
  content: string;
}

/** A stored print job (training evidence, WB-27). */
export class PrintJobDto extends PrintResultDto {
  @ApiProperty({ type: TicketDto, description: 'The ticket as received' })
  ticket: TicketDto;
}

export class PrintJobListDto {
  @ApiProperty({ type: [PrintJobDto] })
  items: PrintJobDto[];
}

/** Printer status for the status strip (DB-5, IR-18). */
export class PrinterStatusDto {
  @ApiProperty({ example: true, description: 'False while the training printer fault is on' })
  online: boolean;
}

/** TRAINING ONLY: printer fault switch (DB-6). */
export class PrinterFaultDto {
  @ApiProperty({ example: true, description: 'true = printing answers 503; false = restore it' })
  @IsBoolean()
  unavailable: boolean;
}

export class PrinterFaultStateDto {
  @ApiProperty({ example: false })
  unavailable: boolean;
}
