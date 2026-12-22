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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { DomainError } from '../../shared/errors/domain-error';
import { ComponentCommandsService } from './application/component-commands.service';
import { LiveEvaluationService } from './application/live-evaluation.service';
import { SessionService } from './application/session.service';
import { StationStatusService } from './application/station-status.service';
import {
  ConfirmResultDto,
  LiveViewDto,
  OperatorListDto,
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

  @Get('status')
  @ApiOperation({ summary: 'Health of both scales, the scanner, the printer and OrgaTEX' })
  @ApiOkResponse({ type: StationStatusDto })
  getStatus(): Promise<StationStatusDto> {
    return this.status.getStatus();
  }
}
