import { Module, OnModuleInit } from '@nestjs/common';
import { TrainingResetRegistry } from '../training-sim/training-reset.registry';
import { TrainingSimModule } from '../training-sim/training-sim.module';
import { DummyScaleSimController } from './scales/dummy-scale-sim.controller';
import { DummyScaleController } from './scales/dummy-scale.controller';
import { DummyScaleService } from './scales/dummy-scale.service';

/**
 * Training substitutes for the station's input devices (unit 002). This bolt: the two scales.
 * The Dummy Scanner joins in bolt 004. Exports nothing: WeighingMS uses SCALE_GATEWAY over HTTP.
 */
@Module({
  imports: [TrainingSimModule],
  controllers: [DummyScaleController, DummyScaleSimController],
  providers: [DummyScaleService],
})
export class DummyDevicesModule implements OnModuleInit {
  constructor(
    private readonly registry: TrainingResetRegistry,
    private readonly scales: DummyScaleService,
  ) {}

  onModuleInit(): void {
    this.registry.register({ name: 'scales', reset: () => Promise.resolve(this.scales.reset()) });
  }
}
