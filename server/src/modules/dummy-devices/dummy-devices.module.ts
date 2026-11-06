import { Module, OnModuleInit } from '@nestjs/common';
import { TrainingResetRegistry } from '../training-sim/training-reset.registry';
import { TrainingSimModule } from '../training-sim/training-sim.module';
import { DummyScaleSimController } from './scales/dummy-scale-sim.controller';
import { DummyScaleController } from './scales/dummy-scale.controller';
import { DummyScaleService } from './scales/dummy-scale.service';
import { DummyScannerSimController } from './scanner/dummy-scanner-sim.controller';
import { DummyScannerController } from './scanner/dummy-scanner.controller';
import { DummyScannerService } from './scanner/dummy-scanner.service';

/**
 * Training substitutes for the station's input devices (unit 002): the two scales and the
 * scanner. Exports nothing: WeighingMS uses SCALE_GATEWAY and SCANNER_GATEWAY over HTTP.
 */
@Module({
  imports: [TrainingSimModule],
  controllers: [
    DummyScaleController,
    DummyScaleSimController,
    DummyScannerController,
    DummyScannerSimController,
  ],
  providers: [DummyScaleService, DummyScannerService],
})
export class DummyDevicesModule implements OnModuleInit {
  constructor(
    private readonly registry: TrainingResetRegistry,
    private readonly scales: DummyScaleService,
    private readonly scanner: DummyScannerService,
  ) {}

  onModuleInit(): void {
    this.registry.register({ name: 'scales', reset: () => Promise.resolve(this.scales.reset()) });
    this.registry.register({ name: 'scanner', reset: () => Promise.resolve(this.scanner.reset()) });
  }
}
