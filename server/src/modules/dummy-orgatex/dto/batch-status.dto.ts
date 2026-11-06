import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

/** The only status a caller may set (U-06). WEIGHED is reached only through consumption. */
export const SETTABLE_STATUSES = ['WEIGHING'] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];

/** U-06 training mechanism: WeighingMS sets a batch to WEIGHING when the operator selects it. */
export class BatchStatusRequestDto {
  @ApiProperty({ enum: SETTABLE_STATUSES, example: 'WEIGHING' })
  @IsIn(SETTABLE_STATUSES)
  status: SettableStatus;
}
