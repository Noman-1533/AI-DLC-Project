import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WeightReadingDto } from './dto/scale.dto';
import {
  DispenseDto,
  OvershootDto,
  RemoveDto,
  ScaleFaultDto,
  ScaleFaultStateDto,
  SetWeightDto,
} from './dto/scale-sim.dto';
import { DummyScaleService } from './dummy-scale.service';

/**
 * TRAINING-ONLY controls that move the dummy scales' weight (DB-4, story 002). They do not exist
 * on a real scale and production-path WeighingMS code never calls `/api/_sim` (architecture test).
 * All values are net milligrams; every action returns the reading at that moment.
 */
@ApiTags('Training only: simulation controls')
@ApiOkResponse({ type: WeightReadingDto })
@ApiNotFoundResponse({ description: 'SCALE_NOT_FOUND' })
@Controller('_sim/scales/:scaleId')
export class DummyScaleSimController {
  constructor(private readonly service: DummyScaleService) {}

  @Post('dispense')
  @HttpCode(200)
  @ApiOperation({
    summary: 'TRAINING ONLY: pour towards a landing weight',
    description: 'Rises fast, then eases in, and settles exactly at landingMg (prototype R-11).',
  })
  dispense(@Param('scaleId') scaleId: string, @Body() body: DispenseDto): WeightReadingDto {
    return this.service.dispense(scaleId, body.landingMg);
  }

  @Post('overshoot')
  @HttpCode(200)
  @ApiOperation({
    summary: 'TRAINING ONLY: pour past the upper limit',
    description: 'Settles at targetMg + 4.8 × toleranceMg (prototype R-12).',
  })
  overshoot(@Param('scaleId') scaleId: string, @Body() body: OvershootDto): WeightReadingDto {
    return this.service.overshoot(scaleId, body.targetMg, body.toleranceMg);
  }

  @Post('set-weight')
  @HttpCode(200)
  @ApiOperation({ summary: 'TRAINING ONLY: show an exact weight at once (boundary tests)' })
  setWeight(@Param('scaleId') scaleId: string, @Body() body: SetWeightDto): WeightReadingDto {
    return this.service.setWeight(scaleId, body.weightMg);
  }

  @Post('remove')
  @HttpCode(200)
  @ApiOperation({ summary: 'TRAINING ONLY: take material off; the weight eases down' })
  remove(@Param('scaleId') scaleId: string, @Body() body: RemoveDto): WeightReadingDto {
    return this.service.remove(scaleId, body.weightMg);
  }

  @Get('fault')
  @ApiOperation({ summary: 'TRAINING ONLY: read the scale fault switches' })
  @ApiOkResponse({ type: ScaleFaultStateDto })
  getFault(@Param('scaleId') scaleId: string): ScaleFaultStateDto {
    return this.service.getFault(scaleId);
  }

  @Post('fault')
  @HttpCode(200)
  @ApiOperation({
    summary: 'TRAINING ONLY: make the scale offline or stale, or restore it',
    description:
      'The weight model keeps running underneath; clearing the fault shows the current weight. ' +
      'The simulation controls keep working during a fault.',
  })
  @ApiOkResponse({ type: ScaleFaultStateDto })
  setFault(@Param('scaleId') scaleId: string, @Body() body: ScaleFaultDto): ScaleFaultStateDto {
    return this.service.setFault(scaleId, body);
  }
}
