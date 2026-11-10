import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DUMMY_ORGATEX_ADAPTER_OPTIONS } from '../src/modules/orgatex-gateway/dummy-orgatex.adapter';
import { DUMMY_PRINTER_ADAPTER_OPTIONS } from '../src/modules/printer-gateway/dummy-printer.adapter';
import { DUMMY_SCALE_ADAPTER_OPTIONS } from '../src/modules/scale-gateway/dummy-scale.adapter';
import { DUMMY_SCANNER_ADAPTER_OPTIONS } from '../src/modules/scanner-gateway/dummy-scanner.adapter';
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

/**
 * Like createTestApp, but listening on a random port with EVERY gateway pointed at this same
 * test server. Use it for WeighingMS features that call the dummies through their gateways:
 * the configured base URLs (.env, port 3000) would otherwise reach the development server and its
 * database.
 */
export async function createServedTestApp(
  options: { clock?: Clock } = {},
): Promise<{ app: INestApplication; baseUrl: string }> {
  // Mutable option objects: the adapters read baseUrl on every call, so it can be set after listen.
  const adapterOptions = [
    DUMMY_ORGATEX_ADAPTER_OPTIONS,
    DUMMY_SCALE_ADAPTER_OPTIONS,
    DUMMY_SCANNER_ADAPTER_OPTIONS,
    DUMMY_PRINTER_ADAPTER_OPTIONS,
  ].map((token) => ({ token, value: { baseUrl: 'http://127.0.0.1:9/api', timeoutMs: 2000 } }));

  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.clock) builder = builder.overrideProvider(CLOCK).useValue(options.clock);
  for (const { token, value } of adapterOptions) {
    builder = builder.overrideProvider(token).useValue(value);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  Logger.overrideLogger(false);
  configureApp(app);
  await app.listen(0);
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api`;
  for (const { value } of adapterOptions) value.baseUrl = baseUrl;
  return { app, baseUrl };
}
