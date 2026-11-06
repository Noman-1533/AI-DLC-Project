import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

/** TRAINING ONLY: scale fault switches (DB-6). Send one or both; an omitted switch is unchanged. */
export class ScaleFaultDto {
  @ApiPropertyOptional({
    example: true,
    description: 'Offline: weight and tare answer 503 SCALE_UNAVAILABLE; status reports offline',
  })
  @IsOptional()
  @IsBoolean()
  offline?: boolean;

  @ApiPropertyOptional({
    example: false,
    description: 'Stale: the reading and its timestamp stop updating (a stopped indicator)',
  })
  @IsOptional()
  @IsBoolean()
  stale?: boolean;
}

export class ScaleFaultStateDto {
  @ApiProperty({ example: 'scale-3kg' })
  scaleId: string;

  @ApiProperty({ example: true })
  offline: boolean;

  @ApiProperty({ example: false })
  stale: boolean;
}

/** All simulation values are NET integer milligrams, i.e. relative to the current tare. */
export class DispenseDto {
  @ApiProperty({ example: 94200, description: 'Net weight to ramp to (mg)' })
  @IsInt()
  @Min(0)
  landingMg: number;
}

export class OvershootDto {
  @ApiProperty({ example: 94000, description: 'Recipe target (mg)' })
  @IsInt()
  @Min(0)
  targetMg: number;

  @ApiProperty({ example: 500, description: 'Recipe tolerance (mg); lands at target + 4.8 × tol' })
  @IsInt()
  @Min(1)
  toleranceMg: number;
}

export class SetWeightDto {
  @ApiProperty({ example: 93500, description: 'Net weight to show at once, stable (mg)' })
  @IsInt()
  @Min(0)
  weightMg: number;
}

export class RemoveDto {
  @ApiProperty({ example: 2000, description: 'Amount taken off the scale (mg)' })
  @IsInt()
  @Min(1)
  weightMg: number;
}
