import { Module } from '@nestjs/common';
import { BatchesModule } from '../batches/batches.module';
import { OrgatexGatewayModule } from '../orgatex-gateway/orgatex-gateway.module';
import { PrinterGatewayModule } from '../printer-gateway/printer-gateway.module';
import { ScaleGatewayModule } from '../scale-gateway/scale-gateway.module';
import { ScannerGatewayModule } from '../scanner-gateway/scanner-gateway.module';
import { ActivationTare } from './application/activation-tare';
import { CompletionService } from './application/completion.service';
import { ComponentCommandsService } from './application/component-commands.service';
import { HistoryService } from './application/history.service';
import { AuditEventRepository } from './infrastructure/audit-event.repository';
import { LiveEvaluationService } from './application/live-evaluation.service';
import { ScaleCatalog } from './application/scale-catalog';
import { SessionService } from './application/session.service';
import { StationStatusService } from './application/station-status.service';
import { OperatorRepository } from './infrastructure/operator.repository';
import { ScryptPinHasher } from './infrastructure/scrypt-pin-hasher';
import { SessionRepository } from './infrastructure/session.repository';
import { SupervisorRepository } from './infrastructure/supervisor.repository';
import { PIN_HASHER } from './application/pin-hasher';
import { WeighingRecordRepository } from './infrastructure/weighing-record.repository';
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
    ComponentCommandsService,
    CompletionService,
    HistoryService,
    AuditEventRepository,
    ActivationTare,
    LiveEvaluationService,
    StationStatusService,
    ScaleCatalog,
    SessionRepository,
    OperatorRepository,
    WeighingRecordRepository,
    SupervisorRepository,
    { provide: PIN_HASHER, useClass: ScryptPinHasher },
  ],
  /** Read by the tickets module (unit 005, bolt 015): the completed session and its records. */
  exports: [SessionRepository, WeighingRecordRepository, AuditEventRepository],
})
export class WeighingModule {}
