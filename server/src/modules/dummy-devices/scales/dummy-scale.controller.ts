import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ScaleListDto, ScaleStatusDto, WeightReadingDto } from './dto/scale.dto';
import { DummyScaleService } from './dummy-scale.service';

/**
 * Dummy Scale - TRAINING SUBSTITUTE for the scale indicators (WB-16 training contract, DB-4).
 * WeighingMS code must reach these endpoints only through SCALE_GATEWAY (SC-1).
 */
@ApiTags('Dummy Scale (training)')
@Controller('scales')
export class DummyScaleController {
  constructor(private readonly service: DummyScaleService) {}

  @Get()
  @ApiOperation({ summary: "The station's scales" })
  @ApiOkResponse({ type: ScaleListDto })
  listScales(): ScaleListDto {
    return this.service.listScales();
  }

  @Get(':scaleId/status')
  @ApiOperation({ summary: 'Scale status (online, stable); online is false while offline' })
  @ApiOkResponse({ type: ScaleStatusDto })
  @ApiNotFoundResponse({ description: 'SCALE_NOT_FOUND' })
  getStatus(@Param('scaleId') scaleId: string): ScaleStatusDto {
    return this.service.getStatus(scaleId);
  }

  @Get(':scaleId/weight')
  @ApiOperation({ summary: 'Current net weight (polled at about 10 Hz)' })
  @ApiOkResponse({ type: WeightReadingDto })
  @ApiNotFoundResponse({ description: 'SCALE_NOT_FOUND' })
  @ApiServiceUnavailableResponse({ description: 'SCALE_UNAVAILABLE (scale offline)' })
  readWeight(@Param('scaleId') scaleId: string): WeightReadingDto {
    return this.service.readWeight(scaleId);
  }

  @Post(':scaleId/tare')
  @HttpCode(200)
  @ApiOperation({ summary: 'Tare: the current weight becomes zero' })
  @ApiOkResponse({ type: WeightReadingDto })
  @ApiNotFoundResponse({ description: 'SCALE_NOT_FOUND' })
  @ApiServiceUnavailableResponse({ description: 'SCALE_UNAVAILABLE (scale offline)' })
  tare(@Param('scaleId') scaleId: string): WeightReadingDto {
    return this.service.tare(scaleId);
  }
}
