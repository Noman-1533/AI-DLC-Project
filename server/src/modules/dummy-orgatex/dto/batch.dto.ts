import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

export const BATCH_STATUSES = ['QUEUED', 'RELEASED', 'WEIGHING', 'WEIGHED', 'CANCELLED'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

/** Dummy OrgaTEX batch header (WB-16 training contract; no claim about the real OrgaTEX, A-01). */
export class BatchDto {
  @ApiProperty({ example: 'B-24187' })
  batchId: string;

  @ApiProperty({ example: 'SO-9931' })
  orderNo: string;

  @ApiProperty({ example: 'JET-04' })
  machine: string;

  @ApiProperty({ example: '100% CTN knit · 480 kg' })
  fabric: string;

  @ApiProperty({ description: 'Fabric weight in integer milligrams', example: 480000000 })
  fabricWeightMg: number;

  @ApiProperty({ example: 'Teal 4C' })
  shade: string;

  @ApiProperty({ example: 5 })
  componentCount: number;

  @ApiProperty({ enum: BATCH_STATUSES, example: 'RELEASED' })
  status: BatchStatus;

  @ApiProperty({ example: 'STN-01' })
  stationId: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-11-05T06:12:00.000Z',
  })
  releasedAt: string | null;
}

export class BatchListDto {
  @ApiProperty({ type: [BatchDto] })
  items: BatchDto[];
}

export class ListBatchesQueryDto {
  @ApiProperty({ required: false, default: 'STN-01', example: 'STN-01' })
  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{1,32}$/, { message: 'stationId must be 1-32 letters, digits or dashes' })
  stationId?: string;
}
