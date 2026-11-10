import { Module } from '@nestjs/common';
import { BatchesModule } from '../batches/batches.module';
import { OrgatexGatewayModule } from '../orgatex-gateway/orgatex-gateway.module';
import { PrinterGatewayModule } from '../printer-gateway/printer-gateway.module';
import { ScaleGatewayModule } from '../scale-gateway/scale-gateway.module';
import { ScannerGatewayModule } from '../scanner-gateway/scanner-gateway.module';
import { LiveEvaluationService } from './application/live-evaluation.service';
import { ScaleCatalog } from './application/scale-catalog';
import { SessionService } from './application/session.service';
import { StationStatusService } from './application/station-status.service';
import { OperatorRepository } from './infrastructure/operator.repository';
import { SessionRepository } from './infrastructure/session.repository';
import { WeighingController } from './weighing.controller';

/**
 * Weighing Session (unit 004, core domain). Reaches other contexts only through the batch & recipe
 * service (unit 003) and the four gateways - never a dummy or another context's tables.
 */
@Module({
  imports: [
    BatchesModule,
    OrgatexGatewayModule,
    ScaleGatewayModule,
    ScannerGatewayModule,
    PrinterGatewayModule,
  ],
  controllers: [WeighingController],
  providers: [
    SessionService,
    LiveEvaluationService,
    StationStatusService,
    ScaleCatalog,
    SessionRepository,
    OperatorRepository,
  ],
})
export class WeighingModule {}
