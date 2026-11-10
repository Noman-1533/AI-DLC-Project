import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrinterFaultDto, PrinterFaultStateDto, PrintJobListDto } from './dto/printer.dto';
import { DummyPrinterService } from './dummy-printer.service';

/**
 * TRAINING-ONLY printer controls (DB-5, DB-6, story 005/002). They do not exist on a real printer,
 * and production-path WeighingMS code never calls `/api/_sim` (architecture test).
 */
@ApiTags('Training only: simulation controls')
@Controller('_sim/printer')
export class DummyPrinterSimController {
  constructor(private readonly service: DummyPrinterService) {}

  @Get('jobs')
  @ApiOperation({ summary: 'TRAINING ONLY: print jobs received since the last reset' })
  @ApiOkResponse({ type: PrintJobListDto })
  listJobs(): PrintJobListDto {
    return this.service.listJobs();
  }

  @Get('fault')
  @ApiOperation({ summary: 'TRAINING ONLY: read the printer fault switch' })
  @ApiOkResponse({ type: PrinterFaultStateDto })
  getFault(): PrinterFaultStateDto {
    return this.service.getFault();
  }

  @Post('fault')
  @HttpCode(200)
  @ApiOperation({ summary: 'TRAINING ONLY: make the printer unavailable, or restore it' })
  @ApiOkResponse({ type: PrinterFaultStateDto })
  setFault(@Body() body: PrinterFaultDto): PrinterFaultStateDto {
    return this.service.setFault(body.unavailable);
  }
}
