import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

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
