import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DummyOrgatexService } from './application/dummy-orgatex.service';
import { ListPostingsQueryDto, OrgatexFaultDto, PostingListDto } from './dto/training.dto';

/**
 * TRAINING-ONLY controls for the Dummy OrgaTEX (DB-6, WB-26 evidence). They do not exist in a
 * real OrgaTEX and production-path WeighingMS code never calls `/api/_sim` (architecture test).
 */
@ApiTags('Training only: simulation controls')
@Controller('_sim/orgatex')
export class DummyOrgatexSimController {
  constructor(private readonly service: DummyOrgatexService) {}

  @Get('fault')
  @ApiOperation({ summary: 'TRAINING ONLY: read the OrgaTEX fault switch' })
  @ApiOkResponse({ type: OrgatexFaultDto })
  getFault(): OrgatexFaultDto {
    return this.service.getFault();
  }

  @Post('fault')
  @HttpCode(200)
  @ApiOperation({
    summary: 'TRAINING ONLY: make the Dummy OrgaTEX unavailable or restore it',
    description: 'While unavailable, every /api/batches… endpoint returns 503 ORGATEX_UNAVAILABLE.',
  })
  @ApiOkResponse({ type: OrgatexFaultDto })
  setFault(@Body() body: OrgatexFaultDto): OrgatexFaultDto {
    return this.service.setFault(body.unavailable, body.lateResponseMs);
  }

  @Get('postings')
  @ApiOperation({ summary: 'TRAINING ONLY: consumption postings received by the Dummy OrgaTEX' })
  @ApiOkResponse({ type: PostingListDto })
  listPostings(@Query() query: ListPostingsQueryDto): Promise<PostingListDto> {
    return this.service.listPostings(query.batchId);
  }
}
