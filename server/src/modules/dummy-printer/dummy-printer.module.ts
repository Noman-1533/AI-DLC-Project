import { Module, OnModuleInit } from '@nestjs/common';
import { TrainingResetRegistry } from '../training-sim/training-reset.registry';
import { TrainingSimModule } from '../training-sim/training-sim.module';
import { DummyPrinterSimController } from './dummy-printer-sim.controller';
import { DummyPrinterController } from './dummy-printer.controller';
import { DummyPrinterService } from './dummy-printer.service';

/**
 * Training substitute for the ticket printer (unit 005, DB-5). Exports nothing: WeighingMS uses
 * PRINTER_GATEWAY over HTTP.
 */
@Module({
  imports: [TrainingSimModule],
  controllers: [DummyPrinterController, DummyPrinterSimController],
  providers: [DummyPrinterService],
})
export class DummyPrinterModule implements OnModuleInit {
  constructor(
    private readonly registry: TrainingResetRegistry,
    private readonly printer: DummyPrinterService,
  ) {}

  onModuleInit(): void {
    this.registry.register({ name: 'printer', reset: () => Promise.resolve(this.printer.reset()) });
  }
}
