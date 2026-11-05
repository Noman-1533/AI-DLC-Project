import { ApiProperty } from '@nestjs/swagger';

export const UOMS = ['g', 'kg'] as const;
export type Uom = (typeof UOMS)[number];

export class RecipeComponentDto {
  @ApiProperty({ example: 3 })
  seq: number;

  @ApiProperty({ example: 'DYE-4471' })
  dyestuffCode: string;

  @ApiProperty({ example: 'Remazol Yellow RGB' })
  name: string;

  @ApiProperty({ description: 'Display colour (hex)', example: '#d9a520' })
  colour: string;

  @ApiProperty({ description: 'Target quantity in integer milligrams', example: 94000 })
  targetMg: number;

  @ApiProperty({ description: 'Absolute ± tolerance in integer milligrams', example: 500 })
  toleranceMg: number;

  @ApiProperty({ enum: UOMS, description: 'Display unit only', example: 'g' })
  uom: Uom;

  @ApiProperty({ example: '2026-0387' })
  lotNo: string;
}

export class RecipeDto {
  @ApiProperty({ example: 'B-24187' })
  batchId: string;

  @ApiProperty({ example: 'Teal 4C' })
  shade: string;

  @ApiProperty({ type: [RecipeComponentDto] })
  items: RecipeComponentDto[];
}
