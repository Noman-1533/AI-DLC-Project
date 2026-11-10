import { Module } from '@nestjs/common';
import { OrgatexGatewayModule } from '../orgatex-gateway/orgatex-gateway.module';
import { StationBatchService } from './application/station-batch.service';
import { ContainerRepository } from './infrastructure/container.repository';
import { StationBatchController } from './station-batch.controller';

/**
 * Batch & Recipe Management (unit 003): the station queue, batch selection and the station
 * recipe with containers. Exports the service for the weighing session (bolt 007).
 */
@Module({
  imports: [OrgatexGatewayModule],
  controllers: [StationBatchController],
  providers: [StationBatchService, ContainerRepository],
  exports: [StationBatchService],
})
export class BatchesModule {}
