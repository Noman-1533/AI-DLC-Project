import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

const ZONES = ['UNDER', 'NEAR', 'OK', 'OVER'];
const BLOCKED = [
  'SCALE_OFFLINE',
  'CONTAINER_MISSING',
  'IDENTITY_MISMATCH',
  'IDENTITY_NOT_VERIFIED',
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

const VERIFICATION = ['UNVERIFIED', 'VERIFIED', 'MISMATCH'];

export class VerificationDto {
  @ApiProperty({ enum: VERIFICATION, example: 'VERIFIED' }) state: string;
  @ApiProperty({ example: 'DYE-4471', nullable: true, type: String }) scannedCode: string | null;
  @ApiProperty({ format: 'date-time', nullable: true, type: String }) at: string | null;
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
  @ApiProperty({ example: '#d9a520', nullable: true, type: String }) colour: string | null;
  @ApiProperty({ example: null, nullable: true, type: Number, description: 'Set when CONFIRMED' })
  actualMg: number | null;
  @ApiProperty({ type: VerificationDto }) verification: VerificationDto;
  @ApiProperty({ enum: ['IN_TOLERANCE', 'OVERRIDDEN'], nullable: true, example: null })
  result: string | null;
  @ApiProperty({ type: () => ComponentOverrideRequestDto, nullable: true })
  overrideRequest: ComponentOverrideRequestDto | null;
}

class ComponentOverrideRequestDto {
  @ApiProperty({ format: 'date-time' }) requestedAt: string;
  @ApiProperty({ example: 'OP-01' }) operatorId: string;
}

export class WriteBackDto {
  @ApiProperty({ enum: ['PENDING', 'CONFIRMED'], example: 'CONFIRMED' }) status: string;
  @ApiProperty({ format: 'uuid', description: 'Sent as Idempotency-Key on every attempt' })
  idempotencyKey: string;
  @ApiProperty({ example: 1 }) attempts: number;
  @ApiProperty({ format: 'date-time', nullable: true, type: String }) lastAttemptAt: string | null;
  @ApiProperty({ nullable: true, type: String, example: null }) lastErrorCode: string | null;
  @ApiProperty({ nullable: true, type: String }) postingId: string | null;
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'OrgaTEX receivedAt: "Written to OrgaTEX · CONFIRMED hh:mm:ss"',
  })
  confirmedAt: string | null;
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
  @ApiProperty({ format: 'date-time', nullable: true, type: String }) completedAt: string | null;
  @ApiProperty({ type: WriteBackDto, nullable: true }) writeBack: WriteBackDto | null;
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
  @ApiProperty({ example: 0, description: 'Surplus in tenths of a percent of target (26 = 2.6 %)' })
  surplusPctTenths: number;
  @ApiProperty({
    enum: ['REMOVE_MATERIAL', 'RETARE', 'QUIT', 'SUPERVISOR_OVERRIDE'],
    isArray: true,
    example: [],
    description: 'Recovery actions while OVER (ADR-005); empty otherwise',
  })
  recoveryActions: string[];
  @ApiProperty({ example: false, description: 'A supervisor override could confirm this reading' })
  overrideAvailable: boolean;
}

export class OverrideRequestViewDto {
  @ApiProperty({ format: 'date-time' }) requestedAt: string;
  @ApiProperty({ example: 'OP-01' }) operatorId: string;
}

export class LiveViewDto {
  @ApiProperty({ format: 'uuid' }) sessionId: string;
  @ApiProperty({
    example: 3,
    nullable: true,
    type: Number,
    description:
      'null once every component is CONFIRMED; scale, reading, evaluation and ' +
      'verification are then null too',
  })
  activeSeq: number | null;
  @ApiProperty({ type: VerificationDto, nullable: true })
  verification: VerificationDto | null;
  @ApiProperty({
    type: OverrideRequestViewDto,
    nullable: true,
    description: 'Set while "OVERRIDE REQUESTED — AWAITING SUPERVISOR"',
  })
  overrideRequest: OverrideRequestViewDto | null;
  @ApiProperty({ type: LiveScaleDto, nullable: true }) scale: LiveScaleDto | null;
  @ApiProperty({ type: LiveReadingDto, nullable: true }) reading: LiveReadingDto | null;
  @ApiProperty({ type: EvaluationDto, nullable: true }) evaluation: EvaluationDto | null;
}

// ─── bolt 010: component commands ────────────────────────────────────────────

export class VerifyScanDto {
  @ApiProperty({ example: 'DYE-4471', description: 'The scanned dyestuff code (trimmed)' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(/^[\x20-\x7E]+$/, { message: 'code must contain printable characters only' })
  code: string;
}

export class RetareResultDto {
  @ApiProperty({ example: 3 }) seq: number;
  @ApiProperty({ example: 'scale-3kg' }) scaleId: string;
  @ApiProperty({ type: LiveReadingDto, description: 'The reading after tare (net 0)' })
  reading: LiveReadingDto;
}

export class VerifyResultDto {
  @ApiProperty({ enum: ['VERIFIED', 'MISMATCH', 'NOT_A_DYESTUFF_CODE'], example: 'VERIFIED' })
  outcome: string;
  @ApiProperty({ example: 'DYE-4471' }) scannedCode: string;
  @ApiProperty({ example: 'DYE-4471' }) expectedCode: string;
  @ApiProperty({ type: VerificationDto }) verification: VerificationDto;
}

class RecordOperatorDto extends SessionOperatorDto {}

class RecordSupervisorDto {
  @ApiProperty({ example: 'SUP-01' }) supervisorId: string;
  @ApiProperty({ example: 'Training Supervisor' }) name: string;
}

export class WeighingRecordDto {
  @ApiProperty({ format: 'uuid' }) recordId: string;
  @ApiProperty({ format: 'uuid' }) sessionId: string;
  @ApiProperty({ example: 'B-24187' }) batchId: string;
  @ApiProperty({ example: 3 }) seq: number;
  @ApiProperty({ example: 'DYE-4471' }) dyestuffCode: string;
  @ApiProperty({ example: 'Remazol Yellow RGB' }) name: string;
  @ApiProperty({ example: '2026-0387' }) lotNo: string;
  @ApiProperty({ example: 'C-12' }) containerId: string;
  @ApiProperty({ example: 214000 }) tareMg: number;
  @ApiProperty({ example: 'scale-3kg' }) scaleId: string;
  @ApiProperty({ example: 94200, description: 'Net weight re-read by the server (T-05)' })
  actualMg: number;
  @ApiProperty({ example: 94000 }) targetMg: number;
  @ApiProperty({ example: 93500 }) tolMinMg: number;
  @ApiProperty({ example: 94500 }) tolMaxMg: number;
  @ApiProperty({ enum: ['IN_TOLERANCE', 'OVERRIDDEN'], example: 'IN_TOLERANCE' }) result: string;
  @ApiProperty({ type: () => RecordSupervisorDto, nullable: true, description: 'OVERRIDDEN only' })
  supervisor: RecordSupervisorDto | null;
  @ApiProperty({ nullable: true, type: String, example: null, description: 'OVERRIDDEN only' })
  overrideReason: string | null;
  @ApiProperty({ example: true, description: 'Stored only; does not gate confirmation' })
  stable: boolean;
  @ApiProperty({ type: RecordOperatorDto }) operator: RecordOperatorDto;
  @ApiProperty({ format: 'date-time' }) confirmedAt: string;
}

export class TareOutcomeDto {
  @ApiProperty({ example: 4 }) seq: number;
  @ApiProperty({ example: 'scale-32kg' }) scaleId: string;
  @ApiProperty({ example: true }) ok: boolean;
  @ApiPropertyOptional({ example: 'SCALE_UNAVAILABLE', description: 'Only when ok is false' })
  errorCode?: string;
}

export class ConfirmResultDto {
  @ApiProperty({ type: WeighingRecordDto }) record: WeighingRecordDto;
  @ApiProperty({ type: SessionViewDto }) session: SessionViewDto;
  @ApiProperty({ type: TareOutcomeDto, nullable: true, description: 'null after the last one' })
  nextTare: TareOutcomeDto | null;
  @ApiProperty({
    type: () => CompletionDto,
    nullable: true,
    description: 'Set when this call completed the batch (ADR-006)',
  })
  completion: CompletionDto | null;
}

export class QuitResultDto {
  @ApiProperty({ example: 3 }) seq: number;
  @ApiProperty({ example: 60000, nullable: true, type: Number }) discardedMg: number | null;
  @ApiProperty({ type: SessionViewDto }) session: SessionViewDto;
}

export class StartSessionResultDto extends SessionViewDto {
  @ApiProperty({ type: TareOutcomeDto, nullable: true }) tare: TareOutcomeDto | null;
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

// ─── bolt 012: supervisor override ───────────────────────────────────────────

export class SupervisorDto {
  @ApiProperty({ example: 'SUP-01' }) supervisorId: string;
  @ApiProperty({ example: 'Training Supervisor' }) name: string;
  @ApiProperty({ example: true, description: 'Preselected in the override dialog' })
  isDefault: boolean;
}

export class SupervisorListDto {
  @ApiProperty({ type: [SupervisorDto] }) items: SupervisorDto[];
}

/** Never logged; validation messages never include the submitted values (NFR-13). */
export class OverrideDto {
  @ApiProperty({ example: 'SUP-01', description: 'From GET /api/station/supervisors' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  supervisorId: string;

  @ApiProperty({ description: 'The supervisor PIN: 4-12 digits. Never logged or returned.' })
  @IsString()
  @Matches(/^\d{4,12}$/, { message: 'pin must be 4-12 digits' })
  pin: string;

  @ApiProperty({ example: 'Over by 0.6 g; batch is a re-dye, agreed with the dyer' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'reason must not be empty' })
  @MaxLength(200, { message: 'reason must be at most 200 characters' })
  @Matches(/^[^\x00-\x1F\x7F]+$/, { message: 'reason must contain printable characters only' })
  reason: string;
}

export class OverrideRequestResultDto {
  @ApiProperty({ example: 3 }) seq: number;
  @ApiProperty({ type: OverrideRequestViewDto, nullable: true })
  overrideRequest: OverrideRequestViewDto | null;
  @ApiPropertyOptional({ example: 96400, description: 'The reading the request was accepted on' })
  weightMg?: number;
}

// ─── bolt 014: completion, write-back, history ───────────────────────────────

class SummaryOperatorDto {
  @ApiProperty({ example: 'OP-01' }) operatorId: string;
  @ApiProperty({ example: 'R. Karim' }) name: string;
  @ApiProperty({ example: 'Shift A' }) shift: string;
}

export class CompletionSummaryDto {
  @ApiProperty({ example: 5 }) componentsWeighed: number;
  @ApiProperty({ example: 5 }) componentCount: number;
  @ApiProperty({ example: true, description: 'false when any record is OVERRIDDEN' })
  allWithinTolerance: boolean;
  @ApiProperty({ example: 35322100, description: 'Sum of the actuals, integer mg' })
  totalDispensedMg: number;
  @ApiProperty({ format: 'date-time' }) startedAt: string;
  @ApiProperty({ format: 'date-time' }) completedAt: string;
  @ApiProperty({ example: 1260000 }) elapsedMs: number;
  @ApiProperty({ type: SummaryOperatorDto }) operator: SummaryOperatorDto;
}

export class CompletionDto {
  @ApiProperty({ format: 'uuid' }) sessionId: string;
  @ApiProperty({ example: 'B-24187' }) batchId: string;
  @ApiProperty({ type: CompletionSummaryDto }) summary: CompletionSummaryDto;
  @ApiProperty({ type: WriteBackDto }) writeBack: WriteBackDto;
}

export class AuditEventDto {
  @ApiProperty({ format: 'uuid' }) eventId: string;
  @ApiProperty({ example: 'WRITE_BACK' }) type: string;
  @ApiProperty({ example: 'OP-01' }) operatorId: string;
  @ApiProperty({ format: 'date-time' }) at: string;
  @ApiProperty({ type: Object, example: { attempt: 1, outcome: 'CONFIRMED' } }) payload: unknown;
}

export class AuditTrailDto {
  @ApiProperty({ type: [AuditEventDto] }) items: AuditEventDto[];
}

export class HistoryRecordListDto {
  @ApiProperty({ type: [WeighingRecordDto] }) items: WeighingRecordDto[];
}
