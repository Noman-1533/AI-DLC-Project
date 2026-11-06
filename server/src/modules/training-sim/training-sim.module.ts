import { Module } from '@nestjs/common';
import { TrainingResetRegistry } from './training-reset.registry';
import { TrainingSimController } from './training-sim.controller';

/** TRAINING ONLY: shared `/api/_sim` controls that span several dummies (the scenario reset). */
@Module({
  controllers: [TrainingSimController],
  providers: [TrainingResetRegistry],
  exports: [TrainingResetRegistry],
})
export class TrainingSimModule {}
