import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { UOMS, type Uom } from './recipe.dto';

export const LINE_RESULTS = ['IN_TOLERANCE', 'OVERRIDDEN'] as const;
export type LineResult = (typeof LINE_RESULTS)[number];

/** Header that makes the consumption posting idempotent (IR-08, NFR-5). */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
/** 1-128 visible ASCII characters. */
export const IDEMPOTENCY_KEY_PATTERN = /^[\x21-\x7E]{1,128}$/;

/** One consumed component (FR-17). Quantities are integer milligrams. */
export class ConsumptionLineDto {
  @ApiProperty({ example: 3, minimum: 1 })
  @IsInt()
  @Min(1)
  seq: number;

  @ApiProperty({ example: 'DYE-4471' })
  @IsString()
  @Length(1, 32)
  dyestuffCode: string;

  @ApiProperty({ example: '2026-0387' })
  @IsString()
  @Length(1, 64)
  lotNo: string;

  @ApiProperty({ example: 94000, description: 'Target in integer milligrams' })
  @IsInt()
  @Min(0)
  targetMg: number;

  @ApiProperty({ example: 94100, description: 'Actual in integer milligrams' })
  @IsInt()
  @Min(0)
  actualMg: number;

  @ApiProperty({ enum: UOMS, example: 'g' })
  @IsIn(UOMS)
  uom: Uom;

  @ApiProperty({ example: 'scale-3kg' })
  @IsString()
  @Length(1, 32)
  scaleId: string;

  @ApiProperty({ enum: LINE_RESULTS, example: 'IN_TOLERANCE' })
  @IsIn(LINE_RESULTS)
  result: LineResult;
}

/**
 * Consumption write-back body (WB-16 training contract). No claim about the real OrgaTEX (A-02).
 */
export class ConsumptionRequestDto {
  @ApiProperty({ example: 'SES-0001' })
  @IsString()
  @Length(1, 64)
  sessionId: string;

  @ApiProperty({ example: 'R. Karim' })
  @IsString()
  @Length(1, 64)
  operator: string;

  @ApiProperty({ format: 'date-time', example: '2026-11-05T07:40:00.000Z' })
  @IsISO8601({ strict: true })
  completedAt: string;

  @ApiProperty({ type: [ConsumptionLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: ConsumptionLineDto) => line.seq, { message: 'lines must have unique seq' })
  @ValidateNested({ each: true })
  @Type(() => ConsumptionLineDto)
  lines: ConsumptionLineDto[];
}

/** Returned on the first posting and, unchanged, on every replay with the same key. */
export class ConsumptionReceiptDto {
  @ApiProperty({ format: 'uuid' })
  postingId: string;

  @ApiProperty({ example: 'B-24187' })
  batchId: string;

  @ApiProperty({ format: 'date-time', example: '2026-11-05T07:40:01.250Z' })
  receivedAt: string;
}
