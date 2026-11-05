import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppConfig } from '../../shared/config/app-config';
import { DummyOrgatexService } from './application/dummy-orgatex.service';
import { BatchDto, BatchListDto, ListBatchesQueryDto } from './dto/batch.dto';
import { RecipeDto } from './dto/recipe.dto';

/**
 * Dummy OrgaTEX - TRAINING SUBSTITUTE for the external MES (WB-16 training contract).
 * WeighingMS code must reach these endpoints only through ORGATEX_GATEWAY (SC-1).
 */
@ApiTags('Dummy OrgaTEX (training)')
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
}
