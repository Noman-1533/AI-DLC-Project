import { Module, OnModuleInit } from '@nestjs/common';
import { TrainingResetRegistry } from '../training-sim/training-reset.registry';
import { TrainingSimModule } from '../training-sim/training-sim.module';
import { DummyOrgatexService } from './application/dummy-orgatex.service';
import { OrgatexFaultState } from './application/orgatex-fault.state';
import { DummyOrgatexSimController } from './dummy-orgatex-sim.controller';
import { DummyOrgatexController } from './dummy-orgatex.controller';
import { OrgatexRepository } from './infrastructure/orgatex.repository';
import { OrgatexAvailableGuard } from './orgatex-available.guard';

/** Training substitute for OrgaTEX. Owns the `orgatex` schema; exports nothing. */
@Module({
  imports: [TrainingSimModule],
  controllers: [DummyOrgatexController, DummyOrgatexSimController],
  providers: [DummyOrgatexService, OrgatexRepository, OrgatexFaultState, OrgatexAvailableGuard],
})
export class DummyOrgatexModule implements OnModuleInit {
  constructor(
    private readonly registry: TrainingResetRegistry,
    private readonly service: DummyOrgatexService,
  ) {}

  onModuleInit(): void {
    this.registry.register({ name: 'orgatex', reset: () => this.service.reset() });
  }
}
