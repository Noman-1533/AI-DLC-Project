import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { DomainError } from '../../shared/errors/domain-error';
import { CompletionService } from './application/completion.service';
import { ComponentCommandsService } from './application/component-commands.service';
import { HistoryService } from './application/history.service';
import { LiveEvaluationService } from './application/live-evaluation.service';
import { SessionService } from './application/session.service';
import { StationStatusService } from './application/station-status.service';
import {
  ConfirmResultDto,
  LiveViewDto,
  OperatorListDto,
  OverrideDto,
  OverrideRequestResultDto,
  AuditTrailDto,
  CompletionDto,
  HistoryRecordListDto,
  WriteBackDto,
  SupervisorListDto,
  QuitResultDto,
  RetareResultDto,
  SessionViewDto,
  StartSessionDto,
  StartSessionResultDto,
  StationStatusDto,
  VerifyResultDto,
  VerifyScanDto,
} from './dto/weighing.dto';

/** The `seq` path parameter: an integer >= 1, else 400 VALIDATION_FAILED before any DB access. */
function invalidSeq(): DomainError {
  return new DomainError('VALIDATION_FAILED', 'Request validation failed', {
    fields: [{ field: 'seq', constraints: ['seq must be an integer >= 1'] }],
  });
}
const seqPipe = new ParseIntPipe({ exceptionFactory: invalidSeq });
function positive(seq: number): number {
  if (seq < 1) throw invalidSeq();
  return seq;
}

const SEQUENCE_409 = 'SESSION_NOT_ACTIVE, ALREADY_CONFIRMED, OUT_OF_SEQUENCE';

/**
 * WeighingMS station API for the weighing session (unit 004): operator picker, start/resume,
 * session view, the polled live evaluation (story 003) and the status strip (story 013).
 */
@ApiTags('Station: weighing')
@Controller('station')
export class WeighingController {
  constructor(
    private readonly sessions: SessionService,
    private readonly live: LiveEvaluationService,
    private readonly status: StationStatusService,
    private readonly commands: ComponentCommandsService,
    private readonly completion: CompletionService,
    private readonly history: HistoryService,
  ) {}

  @Get('operators')
  @ApiOperation({ summary: 'Operators to pick from at session start (D-12)' })
  @ApiOkResponse({ type: OperatorListDto })
  async listOperators(): Promise<OperatorListDto> {
    return { items: await this.sessions.listOperators() };
  }

  @Post('sessions')
  @ApiOperation({
    summary: 'Start or resume weighing a batch',
    description:
      'Selects the batch (RELEASED → WEIGHING) and creates its session (201), or resumes the ' +
      'batch’s active session at its active component (200).',
  })
  @ApiCreatedResponse({ type: StartSessionResultDto, description: 'New session' })
  @ApiOkResponse({ type: StartSessionResultDto, description: 'Resumed session' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND, OPERATOR_NOT_FOUND' })
  @ApiConflictResponse({ description: 'BATCH_NOT_RELEASED, BATCH_ALREADY_WEIGHED' })
  @ApiUnprocessableEntityResponse({ description: 'NO_SUITABLE_SCALE' })
  @ApiServiceUnavailableResponse({ description: 'ORGATEX_UNAVAILABLE, SCALE_UNAVAILABLE' })
  async start(
    @Body() body: StartSessionDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StartSessionResultDto> {
    const { view, created, tare } = await this.sessions.start(body.batchId, body.operatorId);
    res.status(created ? 201 : 200);
    return { ...view, tare };
  }

  @Get('sessions/:sessionId')
  @ApiOperation({ summary: 'A session: header, operator, components and the active one' })
  @ApiOkResponse({ type: SessionViewDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  getSession(@Param('sessionId', ParseUUIDPipe) sessionId: string): Promise<SessionViewDto> {
    return this.sessions.get(sessionId);
  }

  @Get('sessions/:sessionId/live')
  @ApiOperation({
    summary: 'Live reading of the active component’s scale, evaluated (poll ~10 Hz)',
    description:
      'An unavailable scale is reported in the body (scale.online false, canConfirm false, ' +
      'blockedBy SCALE_OFFLINE) with 200, not as 503 (ADR-001).',
  })
  @ApiOkResponse({ type: LiveViewDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  @ApiConflictResponse({ description: 'SESSION_NOT_ACTIVE' })
  getLive(@Param('sessionId', ParseUUIDPipe) sessionId: string): Promise<LiveViewDto> {
    return this.live.live(sessionId);
  }

  @Post('sessions/:sessionId/components/:seq/retare')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Re-tare the active component’s scale (F2, story 004)',
    description: 'Allowed in every zone, including overshoot. Logged as RETARE.',
  })
  @ApiOkResponse({ type: RetareResultDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND, COMPONENT_NOT_FOUND' })
  @ApiConflictResponse({ description: SEQUENCE_409 })
  @ApiServiceUnavailableResponse({ description: 'SCALE_UNAVAILABLE (nothing logged)' })
  retare(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('seq', seqPipe) seq: number,
  ): Promise<RetareResultDto> {
    return this.commands.retare(sessionId, positive(seq));
  }

  @Post('sessions/:sessionId/components/:seq/verify')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Check a scanned dyestuff code against the active component (story 005)',
    description:
      'VERIFIED, MISMATCH (expected code given) or NOT_A_DYESTUFF_CODE (a batch id; nothing ' +
      'changes). A mismatch is an answer, not an error: the confirm that follows is refused.',
  })
  @ApiOkResponse({ type: VerifyResultDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND, COMPONENT_NOT_FOUND' })
  @ApiConflictResponse({ description: SEQUENCE_409 })
  verify(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('seq', seqPipe) seq: number,
    @Body() body: VerifyScanDto,
  ): Promise<VerifyResultDto> {
    return this.commands.verify(sessionId, positive(seq), body.code);
  }

  @Post('sessions/:sessionId/components/:seq/confirm')
  @ApiOperation({
    summary: 'Confirm the active component (OK / F1, story 006)',
    description:
      'No body: the server re-reads the scale and decides (T-05). Creates the insert-only ' +
      'WeighingRecord, moves to the next component and tares its scale. 201 only after commit.',
  })
  @ApiCreatedResponse({ type: ConfirmResultDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND, COMPONENT_NOT_FOUND' })
  @ApiConflictResponse({ description: `${SEQUENCE_409}, CONTAINER_MISSING, IDENTITY_NOT_VERIFIED` })
  @ApiUnprocessableEntityResponse({ description: 'OUT_OF_TOLERANCE, OUT_OF_RANGE (logged)' })
  @ApiServiceUnavailableResponse({ description: 'SCALE_UNAVAILABLE (nothing logged)' })
  confirm(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('seq', seqPipe) seq: number,
  ): Promise<ConfirmResultDto> {
    return this.commands.confirm(sessionId, positive(seq));
  }

  @Post('sessions/:sessionId/components/:seq/quit')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Quit the active component (F4, story 007)',
    description:
      'Discards the weight, logs ABANDON and resets the scan. The component stays ACTIVE, so ' +
      're-selecting the batch resumes here. Works with the scale offline (discardedMg null).',
  })
  @ApiOkResponse({ type: QuitResultDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND, COMPONENT_NOT_FOUND' })
  @ApiConflictResponse({ description: SEQUENCE_409 })
  quit(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('seq', seqPipe) seq: number,
  ): Promise<QuitResultDto> {
    return this.commands.quit(sessionId, positive(seq));
  }

  @Get('supervisors')
  @ApiOperation({ summary: 'Supervisors for the override dialog (D-12); never a PIN or hash' })
  @ApiOkResponse({ type: SupervisorListDto })
  async listSupervisors(): Promise<SupervisorListDto> {
    return { items: await this.sessions.listSupervisors() };
  }

  @Post('sessions/:sessionId/components/:seq/override-request')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ask for a supervisor (story 009 AC6)',
    description:
      'Only while an override would apply (out of tolerance, on a fresh reading). Every screen ' +
      'then shows "OVERRIDE REQUESTED — AWAITING SUPERVISOR". Logged as OVERRIDE_REQUESTED.',
  })
  @ApiOkResponse({ type: OverrideRequestResultDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND, COMPONENT_NOT_FOUND' })
  @ApiConflictResponse({
    description: `${SEQUENCE_409}, CONTAINER_MISSING, IDENTITY_NOT_VERIFIED, OVERRIDE_NOT_APPLICABLE`,
  })
  @ApiUnprocessableEntityResponse({ description: 'OUT_OF_RANGE' })
  @ApiServiceUnavailableResponse({ description: 'SCALE_UNAVAILABLE' })
  requestOverride(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('seq', seqPipe) seq: number,
  ): Promise<OverrideRequestResultDto> {
    return this.commands.requestOverride(sessionId, positive(seq));
  }

  @Post('sessions/:sessionId/components/:seq/override-request/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Withdraw the request for a supervisor (idempotent)',
    description: 'A POST action, not DELETE: the station API has no PUT/PATCH/DELETE (C-01 guard).',
  })
  @ApiOkResponse({ type: OverrideRequestResultDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND, COMPONENT_NOT_FOUND' })
  @ApiConflictResponse({ description: SEQUENCE_409 })
  cancelOverride(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('seq', seqPipe) seq: number,
  ): Promise<OverrideRequestResultDto> {
    return this.commands.cancelOverride(sessionId, positive(seq));
  }

  @Post('sessions/:sessionId/components/:seq/override')
  @ApiOperation({
    summary: 'Supervisor override: confirm an out-of-tolerance weight (story 009, ADR-005)',
    description:
      'Supervisor id, PIN and a mandatory reason. The server re-reads the scale; the record ' +
      'result is OVERRIDDEN. The PIN is never logged or returned (NFR-13).',
  })
  @ApiCreatedResponse({ type: ConfirmResultDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED (e.g. empty reason)' })
  @ApiForbiddenResponse({ description: 'INVALID_SUPERVISOR_PIN (logged as OVERRIDE_REFUSED)' })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND, COMPONENT_NOT_FOUND' })
  @ApiConflictResponse({
    description: `${SEQUENCE_409}, CONTAINER_MISSING, IDENTITY_NOT_VERIFIED, OVERRIDE_NOT_APPLICABLE`,
  })
  @ApiUnprocessableEntityResponse({ description: 'OUT_OF_RANGE' })
  @ApiServiceUnavailableResponse({ description: 'SCALE_UNAVAILABLE' })
  override(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('seq', seqPipe) seq: number,
    @Body() body: OverrideDto,
  ): Promise<ConfirmResultDto> {
    return this.commands.override(
      sessionId,
      positive(seq),
      body.supervisorId,
      body.pin,
      body.reason,
    );
  }

  @Post('sessions/:sessionId/complete')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Complete the batch (story 010, ADR-006)',
    description:
      'Normally the last confirmation completes the batch itself. This call completes a session ' +
      'whose components are all confirmed, and is idempotent: a COMPLETE session gets the same ' +
      'answer. The first write-back to OrgaTEX runs right after the completion.',
  })
  @ApiOkResponse({ type: CompletionDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  @ApiConflictResponse({ description: 'BATCH_INCOMPLETE' })
  complete(@Param('sessionId', ParseUUIDPipe) sessionId: string): Promise<CompletionDto> {
    return this.completion.complete(sessionId);
  }

  @Post('sessions/:sessionId/write-back')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Retry the OrgaTEX write-back (story 011, D-13)',
    description:
      'PENDING → one attempt with the same Idempotency-Key and body; CONFIRMED → no call. A ' +
      'failure is a state (200, status PENDING, lastErrorCode), not an HTTP error.',
  })
  @ApiOkResponse({ type: WriteBackDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  @ApiConflictResponse({ description: 'SESSION_NOT_COMPLETE' })
  retryWriteBack(@Param('sessionId', ParseUUIDPipe) sessionId: string): Promise<WriteBackDto> {
    return this.completion.retry(sessionId);
  }

  @Get('sessions/:sessionId/summary')
  @ApiOperation({ summary: 'Completion summary and write-back state (story 010)' })
  @ApiOkResponse({ type: CompletionDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  @ApiConflictResponse({ description: 'SESSION_NOT_COMPLETE' })
  getSummary(@Param('sessionId', ParseUUIDPipe) sessionId: string): Promise<CompletionDto> {
    return this.completion.summary(sessionId);
  }

  @Get('sessions/:sessionId/audit')
  @ApiOperation({ summary: 'The session audit trail, oldest first (story 012, FR-19); read only' })
  @ApiOkResponse({ type: AuditTrailDto })
  @ApiNotFoundResponse({ description: 'SESSION_NOT_FOUND' })
  getAudit(@Param('sessionId', ParseUUIDPipe) sessionId: string): Promise<AuditTrailDto> {
    return this.history.auditTrail(sessionId);
  }

  @Get('batches/:batchId/records')
  @ApiOperation({
    summary: 'A batch weighing history: every record with its snapshots (story 012, WB-25)',
    description: 'Read only. `{ items: [] }` for a batch never weighed.',
  })
  @ApiOkResponse({ type: HistoryRecordListDto })
  getRecords(@Param('batchId') batchId: string): Promise<HistoryRecordListDto> {
    return this.history.recordsForBatch(batchId);
  }

  @Get('status')
  @ApiOperation({ summary: 'Health of both scales, the scanner, the printer and OrgaTEX' })
  @ApiOkResponse({ type: StationStatusDto })
  getStatus(): Promise<StationStatusDto> {
    return this.status.getStatus();
  }
}
