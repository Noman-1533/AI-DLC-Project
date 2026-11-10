import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { StationBatchService } from './application/station-batch.service';
import {
  ContainerListDto,
  SelectionResultDto,
  StationQueueDto,
  StationRecipeDto,
} from './dto/station.dto';

/**
 * WeighingMS station API for batches (unit 003, boundary B1). The UI talks only to this; OrgaTEX
 * is reached through ORGATEX_GATEWAY (plan decision 1). Recipes are read-only here (C-01).
 */
@ApiTags('Station: batches')
@ApiServiceUnavailableResponse({ description: 'ORGATEX_UNAVAILABLE' })
@Controller('station')
export class StationBatchController {
  constructor(private readonly service: StationBatchService) {}

  @Get('batches')
  @ApiOperation({ summary: 'Batch queue for this station, with what the operator may do' })
  @ApiOkResponse({ type: StationQueueDto })
  getQueue(): Promise<StationQueueDto> {
    return this.service.getQueue();
  }

  @Post('batches/:batchId/select')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Select a batch (touch or scan)',
    description:
      'RELEASED → set WEIGHING; WEIGHING → resume with no change. Returns the batch header ' +
      'and the station recipe.',
  })
  @ApiOkResponse({ type: SelectionResultDto })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND' })
  @ApiConflictResponse({ description: 'BATCH_NOT_RELEASED (QUEUED, WEIGHED or CANCELLED)' })
  select(@Param('batchId') batchId: string): Promise<SelectionResultDto> {
    return this.service.select(batchId);
  }

  @Get('batches/:batchId/recipe')
  @ApiOperation({ summary: 'Station recipe: lines with lot, container and tare' })
  @ApiOkResponse({ type: StationRecipeDto })
  @ApiNotFoundResponse({ description: 'BATCH_NOT_FOUND' })
  getRecipe(@Param('batchId') batchId: string): Promise<StationRecipeDto> {
    return this.service.getRecipe(batchId);
  }

  @Get('containers')
  @ApiOperation({ summary: 'Container + tare master' })
  @ApiOkResponse({ type: ContainerListDto })
  async listContainers(): Promise<ContainerListDto> {
    return { items: await this.service.listContainers() };
  }
}
