import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { CLOCK, Clock } from '../src/shared/clock/clock';

/** A clock the test moves by hand, so the dummy scale simulation is exact. */
export class FakeClock implements Clock {
  constructor(private ms = Date.parse('2026-11-06T07:00:00.000Z')) {}

  now(): number {
    return this.ms;
  }

  advance(ms: number): void {
    this.ms += ms;
  }
}

/**
 * Boots the real AppModule with the production request pipeline, against weighingms_test.
 * Pass a FakeClock to control time-based dummies (the scale simulation).
 */
export async function createTestApp(options: { clock?: Clock } = {}): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.clock) builder = builder.overrideProvider(CLOCK).useValue(options.clock);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  Logger.overrideLogger(false);
  configureApp(app);
  await app.init();
  return app;
}
