import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { ConsumptionLineDto } from './consumption.dto';

/** A stored consumption posting, as the training read returns it (WB-26 evidence). */
export class PostingDto {
  @ApiProperty({ format: 'uuid' })
  postingId: string;

  @ApiProperty({ example: 'B-24187' })
  batchId: string;

  @ApiProperty({ example: 'SES-0001' })
  idempotencyKey: string;

  @ApiProperty({ example: 'SES-0001' })
  sessionId: string;

  @ApiProperty({ example: 'R. Karim' })
  operator: string;

  @ApiProperty({ format: 'date-time' })
  completedAt: string;

  @ApiProperty({ format: 'date-time' })
  receivedAt: string;

  @ApiProperty({ type: [ConsumptionLineDto] })
  lines: ConsumptionLineDto[];
}

export class PostingListDto {
  @ApiProperty({ type: [PostingDto] })
  items: PostingDto[];
}

export class ListPostingsQueryDto {
  @ApiProperty({ required: false, example: 'B-24187' })
  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{1,32}$/, { message: 'batchId must be 1-32 letters, digits or dashes' })
  batchId?: string;
}

/** Training fault switch for the Dummy OrgaTEX (DB-6). */
export class OrgatexFaultDto {
  @ApiProperty({ example: true, description: 'true = every /api/batches… endpoint returns 503' })
  @IsBoolean()
  unavailable: boolean;

  @ApiPropertyOptional({
    example: 0,
    description:
      'Bolt 014: the consumption endpoint stores the posting, then answers this many ms late ' +
      '(0 = off). Shows an ambiguous write-back failure; the reset sets it back to 0.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30000)
  lateResponseMs?: number;
}
