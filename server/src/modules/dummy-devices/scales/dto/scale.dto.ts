import { ApiProperty } from '@nestjs/swagger';
import {
  SCALE_CLASSES,
  type ScaleClass,
} from '../../../../shared/training-scenario/training-scenario';

/** A dummy scale (WB-16 training contract; no claim about the real indicators, A-05). */
export class ScaleDto {
  @ApiProperty({ example: 'scale-3kg' })
  scaleId: string;

  @ApiProperty({ enum: SCALE_CLASSES, example: 'precision' })
  class: ScaleClass;

  @ApiProperty({ example: 3000000, description: 'Capacity in integer milligrams' })
  capacityMg: number;

  @ApiProperty({ example: 100, description: 'Smallest displayed step in integer milligrams' })
  resolutionMg: number;
}

export class ScaleListDto {
  @ApiProperty({ type: [ScaleDto] })
  items: ScaleDto[];
}

export class ScaleStatusDto {
  @ApiProperty({ example: 'scale-3kg' })
  scaleId: string;

  @ApiProperty({
    example: true,
    description: 'False while the scale is offline (training fault switch, DB-6)',
  })
  online: boolean;

  @ApiProperty({ example: true })
  isStable: boolean;
}

/** One weight sample (FR-9). */
export class WeightReadingDto {
  @ApiProperty({ example: 'scale-3kg' })
  scaleId: string;

  @ApiProperty({
    example: 94200,
    description:
      'Net weight (gross − tare) in integer mg, rounded to the resolution; may be negative',
  })
  weightMg: number;

  @ApiProperty({ example: true, description: 'False while the weight is still moving' })
  isStable: boolean;

  @ApiProperty({ example: false, description: 'True when the load is above capacity' })
  isOverCapacity: boolean;

  @ApiProperty({ format: 'date-time', example: '2026-11-06T07:40:00.034Z' })
  timestamp: string;
}
