import { ApiProperty } from '@nestjs/swagger';

const STATUSES = ['QUEUED', 'RELEASED', 'WEIGHING', 'WEIGHED', 'CANCELLED'];

/** A queue entry as the station sees it (story 001). */
export class StationBatchDto {
  @ApiProperty({ example: 'B-24187' })
  batchId: string;

  @ApiProperty({ example: 'SO-9931' })
  orderNo: string;

  @ApiProperty({ example: 'JET-04' })
  machine: string;

  @ApiProperty({ example: '100% CTN knit · 480 kg' })
  fabric: string;

  @ApiProperty({ example: 'Teal 4C' })
  shade: string;

  @ApiProperty({ example: 5 })
  componentCount: number;

  @ApiProperty({ enum: STATUSES, example: 'RELEASED' })
  status: string;

  @ApiProperty({ example: true, description: 'RELEASED: the operator may start it' })
  isSelectable: boolean;

  @ApiProperty({ example: false, description: 'WEIGHING: the operator may resume it' })
  isResumable: boolean;
}

export class StationQueueDto {
  @ApiProperty({ example: 'STN-01' })
  stationId: string;

  @ApiProperty({
    format: 'date-time',
    example: '2026-11-10T07:00:00.000Z',
    description: 'When OrgaTEX answered ("Queue received from OrgaTEX at hh:mm")',
  })
  receivedAt: string;

  @ApiProperty({ type: [StationBatchDto] })
  items: StationBatchDto[];
}

/** One recipe component with its lot (OrgaTEX) and container (WeighingMS master), story 003. */
export class StationRecipeLineDto {
  @ApiProperty({ example: 3 })
  seq: number;

  @ApiProperty({ example: 'DYE-4471' })
  dyestuffCode: string;

  @ApiProperty({ example: 'Remazol Yellow RGB' })
  name: string;

  @ApiProperty({ example: '#d9a520' })
  colour: string;

  @ApiProperty({ example: 94000, description: 'Integer milligrams' })
  targetMg: number;

  @ApiProperty({ example: 500, description: 'Absolute ± tolerance, integer milligrams (D-02)' })
  toleranceMg: number;

  @ApiProperty({ enum: ['g', 'kg'], example: 'g' })
  uom: string;

  @ApiProperty({ example: '2026-0387' })
  lotNo: string;

  @ApiProperty({ type: String, nullable: true, example: 'C-12' })
  containerId: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 214000, description: 'Integer milligrams' })
  tareMg: number | null;

  @ApiProperty({
    type: [String],
    enum: ['CONTAINER_MISSING'],
    example: [],
    description: 'CONTAINER_MISSING when no container is assigned',
  })
  flags: string[];
}

export class StationRecipeDto {
  @ApiProperty({ example: 'B-24187' })
  batchId: string;

  @ApiProperty({ example: 'Teal 4C' })
  shade: string;

  @ApiProperty({ example: 5 })
  componentCount: number;

  @ApiProperty({ type: [StationRecipeLineDto] })
  items: StationRecipeLineDto[];
}

export class SelectionResultDto {
  @ApiProperty({ type: StationBatchDto, description: 'The batch header for the top bar' })
  batch: StationBatchDto;

  @ApiProperty({ example: false, description: 'True when it was already WEIGHING (resume)' })
  isResume: boolean;

  @ApiProperty({ type: StationRecipeDto })
  recipe: StationRecipeDto;
}

export class ContainerDto {
  @ApiProperty({ example: 'C-12' })
  containerId: string;

  @ApiProperty({ example: 214000, description: 'Integer milligrams' })
  tareMg: number;

  @ApiProperty({ enum: ['precision', 'floor'], example: 'precision' })
  scaleClass: string;
}

export class ContainerListDto {
  @ApiProperty({ type: [ContainerDto] })
  items: ContainerDto[];
}
