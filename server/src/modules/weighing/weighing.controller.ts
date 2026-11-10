import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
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
import { LiveEvaluationService } from './application/live-evaluation.service';
import { SessionService } from './application/session.service';
import { StationStatusService } from './application/station-status.service';
import {
  LiveViewDto,
  OperatorListDto,
  SessionViewDto,
  StartSessionDto,
  StationStatusDto,
} from './dto/weighing.dto';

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
  @ApiCreatedResponse({ type: SessionViewDto, description: 'New session' })
  @ApiOkResponse({ type: SessionViewDto, description: 'Resumed session' })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND, OPERATOR_NOT_FOUND' })
  @ApiConflictResponse({ description: 'BATCH_NOT_RELEASED, BATCH_ALREADY_WEIGHED' })
  @ApiUnprocessableEntityResponse({ description: 'NO_SUITABLE_SCALE' })
  @ApiServiceUnavailableResponse({ description: 'ORGATEX_UNAVAILABLE, SCALE_UNAVAILABLE' })
  async start(
    @Body() body: StartSessionDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionViewDto> {
    const { view, created } = await this.sessions.start(body.batchId, body.operatorId);
    res.status(created ? 201 : 200);
    return view;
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

  @Get('status')
  @ApiOperation({ summary: 'Health of both scales, the scanner, the printer and OrgaTEX' })
  @ApiOkResponse({ type: StationStatusDto })
  getStatus(): Promise<StationStatusDto> {
    return this.status.getStatus();
  }
}
