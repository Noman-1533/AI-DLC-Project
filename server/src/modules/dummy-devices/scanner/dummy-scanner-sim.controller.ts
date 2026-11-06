import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  ScanDto,
  ScanListDto,
  ScannerFaultDto,
  ScannerFaultStateDto,
  ScanResultDto,
} from './dto/scanner.dto';
import { DummyScannerService } from './dummy-scanner.service';

/**
 * TRAINING-ONLY scanner controls (DB-3, DB-6, story 004). They do not exist on a real scanner, and
 * production-path WeighingMS code never calls `/api/_sim` (architecture test).
 */
@ApiTags('Training only: simulation controls')
@Controller('_sim/scanner')
export class DummyScannerSimController {
  constructor(private readonly service: DummyScannerService) {}

  @Post('scan')
  @HttpCode(201)
  @ApiOperation({
    summary: 'TRAINING ONLY: scan a code',
    description:
      'Records the scan and returns the keystrokes a keyboard-wedge scanner would type into the ' +
      'page (code + Enter). The simulation panel types them into the page (bolt 009).',
  })
  @ApiCreatedResponse({ type: ScanResultDto })
  @ApiServiceUnavailableResponse({ description: 'SCANNER_UNAVAILABLE (scanner offline)' })
  scan(@Body() body: ScanDto): ScanResultDto {
    return this.service.scan(body.code);
  }

  @Get('scans')
  @ApiOperation({ summary: 'TRAINING ONLY: scans injected since the last reset' })
  @ApiOkResponse({ type: ScanListDto })
  listScans(): ScanListDto {
    return this.service.listScans();
  }

  @Get('fault')
  @ApiOperation({ summary: 'TRAINING ONLY: read the scanner fault switch' })
  @ApiOkResponse({ type: ScannerFaultStateDto })
  getFault(): ScannerFaultStateDto {
    return this.service.getFault();
  }

  @Post('fault')
  @HttpCode(200)
  @ApiOperation({ summary: 'TRAINING ONLY: make the scanner offline, or restore it' })
  @ApiOkResponse({ type: ScannerFaultStateDto })
  setFault(@Body() body: ScannerFaultDto): ScannerFaultStateDto {
    return this.service.setFault(body.offline);
  }
}
