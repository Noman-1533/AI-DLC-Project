import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ScannerStatusDto } from './dto/scanner.dto';
import { DummyScannerService } from './dummy-scanner.service';

/**
 * Dummy Scanner - TRAINING SUBSTITUTE for the barcode scanner's status (DB-3).
 * WeighingMS code must reach it only through SCANNER_GATEWAY (SC-1).
 */
@ApiTags('Dummy Scanner (training)')
@Controller('scanner')
export class DummyScannerController {
  constructor(private readonly service: DummyScannerService) {}

  @Get('status')
  @ApiOperation({ summary: 'Scanner status (online, last scan)' })
  @ApiOkResponse({ type: ScannerStatusDto })
  getStatus(): ScannerStatusDto {
    return this.service.getStatus();
  }
}
