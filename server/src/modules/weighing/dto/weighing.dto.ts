import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

const ZONES = ['UNDER', 'NEAR', 'OK', 'OVER'];
const BLOCKED = [
  'SCALE_OFFLINE',
  'CONTAINER_MISSING',
  'OUT_OF_RANGE',
  'UNDER_TOLERANCE',
  'OVER_TOLERANCE',
];

export class StartSessionDto {
  @ApiProperty({ example: 'B-24187' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  batchId: string;

  @ApiProperty({ example: 'OP-01', description: 'From GET /api/station/operators' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  operatorId: string;
}

export class OperatorDto {
  @ApiProperty({ example: 'OP-01' })
  operatorId: string;

  @ApiProperty({ example: 'R. Karim' })
  name: string;

  @ApiProperty({ example: 'Shift A' })
  shift: string;

  @ApiProperty({ example: true, description: 'Preselected in the picker' })
  isDefault: boolean;
}

export class OperatorListDto {
  @ApiProperty({ type: [OperatorDto] })
  items: OperatorDto[];
}

class SessionBatchDto {
  @ApiProperty({ example: 'B-24187' }) batchId: string;
  @ApiProperty({ example: 'SO-9931' }) orderNo: string;
  @ApiProperty({ example: 'JET-04' }) machine: string;
  @ApiProperty({ example: 'Teal 4C' }) shade: string;
}

class SessionOperatorDto {
  @ApiProperty({ example: 'OP-01' }) operatorId: string;
  @ApiProperty({ example: 'R. Karim' }) name: string;
  @ApiProperty({ example: 'Shift A' }) shift: string;
}

class ComponentScaleDto {
  @ApiProperty({ example: 'scale-3kg' }) scaleId: string;
  @ApiProperty({ example: '3 kg precision' }) label: string;
  @ApiProperty({ example: 'g' }) uom: string;
}

export class SessionComponentDto {
  @ApiProperty({ example: 3 }) seq: number;
  @ApiProperty({ example: 'DYE-4471' }) dyestuffCode: string;
  @ApiProperty({ example: 'Remazol Yellow RGB' }) name: string;
  @ApiProperty({ example: 'g' }) uom: string;
  @ApiProperty({ example: '2026-0387' }) lotNo: string;
  @ApiProperty({ example: 'C-12', nullable: true, type: String }) containerId: string | null;
  @ApiProperty({ example: 214000, nullable: true, type: Number }) tareMg: number | null;
  @ApiProperty({ example: 94000 }) targetMg: number;
  @ApiProperty({ example: 500 }) toleranceMg: number;
  @ApiProperty({ example: 93500 }) minMg: number;
  @ApiProperty({ example: 94500 }) maxMg: number;
  @ApiProperty({ type: ComponentScaleDto }) scale: ComponentScaleDto;
  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'CONFIRMED'], example: 'ACTIVE' }) state: string;
}

export class SessionViewDto {
  @ApiProperty({ format: 'uuid' }) sessionId: string;
  @ApiProperty({ example: 'B-24187' }) batchId: string;
  @ApiProperty({ enum: ['ACTIVE', 'COMPLETE'], example: 'ACTIVE' }) status: string;
  @ApiProperty({ example: false, description: 'True when an existing session was resumed' })
  isResume: boolean;
  @ApiProperty({ type: SessionBatchDto }) batch: SessionBatchDto;
  @ApiProperty({ type: SessionOperatorDto }) operator: SessionOperatorDto;
  @ApiProperty({ format: 'date-time' }) startedAt: string;
  @ApiProperty({ example: 1, nullable: true, type: Number }) activeSeq: number | null;
  @ApiProperty({ type: [SessionComponentDto] }) components: SessionComponentDto[];
}

class LiveScaleDto {
  @ApiProperty({ example: 'scale-3kg' }) scaleId: string;
  @ApiProperty({ example: '3 kg precision', nullable: true, type: String }) label: string | null;
  @ApiProperty({ example: 'g', nullable: true, type: String }) uom: string | null;
  @ApiProperty({ example: 3000000, nullable: true, type: Number }) capacityMg: number | null;
  @ApiProperty({ example: true }) online: boolean;
  @ApiPropertyOptional({
    example: null,
    nullable: true,
    type: String,
    description: 'e.g. SCALE_UNAVAILABLE',
  })
  errorCode: string | null;
}

class LiveReadingDto {
  @ApiProperty({ example: 60000, description: 'Net weight, integer mg; may be negative' })
  weightMg: number;
  @ApiProperty({ example: true, description: 'Shown only; does not gate confirmation (T-05)' })
  stable: boolean;
  @ApiProperty({ format: 'date-time' }) at: string;
}

class EvaluationDto {
  @ApiProperty({ enum: ZONES, nullable: true, example: 'UNDER' }) zone: string | null;
  @ApiProperty({ example: 34000 }) remainingMg: number;
  @ApiProperty({ example: 125333, description: 'target × 4/3' }) barMaxMg: number;
  @ApiProperty({ example: 60000 }) fillMg: number;
  @ApiProperty({ example: 94000 }) targetMg: number;
  @ApiProperty({ example: 93500 }) minMg: number;
  @ApiProperty({ example: 94500 }) maxMg: number;
  @ApiProperty({ example: 0, description: 'weighed − target while OVER' }) surplusMg: number;
  @ApiProperty({ example: false }) canConfirm: boolean;
  @ApiProperty({ enum: BLOCKED, nullable: true, example: 'UNDER_TOLERANCE' })
  blockedBy: string | null;
}

export class LiveViewDto {
  @ApiProperty({ format: 'uuid' }) sessionId: string;
  @ApiProperty({ example: 3 }) activeSeq: number;
  @ApiProperty({ type: LiveScaleDto }) scale: LiveScaleDto;
  @ApiProperty({ type: LiveReadingDto, nullable: true }) reading: LiveReadingDto | null;
  @ApiProperty({ type: EvaluationDto }) evaluation: EvaluationDto;
}

class DeviceHealthDto {
  @ApiProperty({ enum: ['online', 'offline', 'unknown'], example: 'online' }) state: string;
  @ApiProperty({ nullable: true, type: String, example: null }) errorCode: string | null;
  @ApiProperty({ format: 'date-time' }) checkedAt: string;
}

export class StationStatusDto {
  @ApiProperty({ type: DeviceHealthDto }) scale3kg: DeviceHealthDto;
  @ApiProperty({ type: DeviceHealthDto }) scale32kg: DeviceHealthDto;
  @ApiProperty({ type: DeviceHealthDto }) scanner: DeviceHealthDto;
  @ApiProperty({ type: DeviceHealthDto }) printer: DeviceHealthDto;
  @ApiProperty({ type: DeviceHealthDto }) orgatex: DeviceHealthDto;
}
