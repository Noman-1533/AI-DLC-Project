import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AppConfig } from '../../shared/config/app-config';
import { DummyOrgatexService } from './application/dummy-orgatex.service';
import { BatchDto, BatchListDto, ListBatchesQueryDto } from './dto/batch.dto';
import { BatchStatusRequestDto } from './dto/batch-status.dto';
import {
  ConsumptionReceiptDto,
  ConsumptionRequestDto,
  IDEMPOTENCY_KEY_HEADER,
} from './dto/consumption.dto';
import { RecipeDto } from './dto/recipe.dto';
import { OrgatexAvailableGuard } from './orgatex-available.guard';

/**
 * Dummy OrgaTEX - TRAINING SUBSTITUTE for the external MES (WB-16 training contract).
 * WeighingMS code must reach these endpoints only through ORGATEX_GATEWAY (SC-1).
 * While the training fault is on, every endpoint here answers 503 ORGATEX_UNAVAILABLE (DB-6).
 */
@ApiTags('Dummy OrgaTEX (training)')
@ApiServiceUnavailableResponse({ description: 'ORGATEX_UNAVAILABLE (training fault switched on)' })
@UseGuards(OrgatexAvailableGuard)
@Controller('batches')
export class DummyOrgatexController {
  constructor(
    private readonly service: DummyOrgatexService,
    private readonly config: AppConfig,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Batch queue for a station' })
  @ApiOkResponse({ type: BatchListDto })
  listBatches(@Query() query: ListBatchesQueryDto): Promise<BatchListDto> {
    return this.service.listBatches(query.stationId ?? this.config.stationId);
  }

  @Get(':batchId')
  @ApiOperation({ summary: 'Batch header' })
  @ApiOkResponse({ type: BatchDto })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND' })
  getBatch(@Param('batchId') batchId: string): Promise<BatchDto> {
    return this.service.getBatch(batchId);
  }

  @Get(':batchId/recipe')
  @ApiOperation({ summary: 'Batch recipe (components in sequence)' })
  @ApiOkResponse({ type: RecipeDto })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND' })
  getRecipe(@Param('batchId') batchId: string): Promise<RecipeDto> {
    return this.service.getRecipe(batchId);
  }

  @Post(':batchId/status')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Set the batch to WEIGHING (training mechanism, U-06)',
    description:
      'RELEASED → WEIGHING; repeating it on a WEIGHING batch is a no-op (resume). ' +
      'WEIGHED is reached only through the consumption posting.',
  })
  @ApiOkResponse({ type: BatchDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND' })
  @ApiConflictResponse({ description: 'BATCH_NOT_RELEASED · BATCH_ALREADY_WEIGHED' })
  setStatus(
    @Param('batchId') batchId: string,
    @Body() body: BatchStatusRequestDto,
  ): Promise<BatchDto> {
    return this.service.setStatus(batchId, body.status);
  }

  @Post(':batchId/consumption')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Post actual consumption (idempotent write-back, FR-17)',
    description:
      'Stores the posting and marks the batch WEIGHED. Replaying the same Idempotency-Key with ' +
      'the same body returns the original receipt and stores nothing new. Training contract ' +
      'only; no claim about the real OrgaTEX (A-02).',
  })
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true, example: 'SES-0001' })
  @ApiOkResponse({ type: ConsumptionReceiptDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_FAILED (body or missing Idempotency-Key)' })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND' })
  @ApiConflictResponse({
    description: 'IDEMPOTENCY_CONFLICT · BATCH_NOT_RELEASED · BATCH_ALREADY_WEIGHED',
  })
  async postConsumption(
    @Param('batchId') batchId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER.toLowerCase()) idempotencyKey: string | undefined,
    @Body() body: ConsumptionRequestDto,
  ): Promise<ConsumptionReceiptDto> {
    const receipt = await this.service.postConsumption(batchId, idempotencyKey, body);
    // Training fault (bolt 014): the posting is STORED, then the answer comes late, so the
    // caller times out on a posting OrgaTEX has (story 011 AC4). Off unless switched on.
    const lateMs = this.service.getFault().lateResponseMs;
    if (lateMs > 0) await new Promise((resolve) => setTimeout(resolve, lateMs));
    return receipt;
  }
}
