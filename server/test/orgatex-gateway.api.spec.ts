import { INestApplication } from '@nestjs/common';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import {
  DUMMY_ORGATEX_ADAPTER_OPTIONS,
  DummyOrgatexAdapter,
} from '../src/modules/orgatex-gateway/dummy-orgatex.adapter';
import { ORGATEX_GATEWAY, OrgatexGateway } from '../src/modules/orgatex-gateway/orgatex.gateway';
import { DomainError } from '../src/shared/errors/domain-error';
import { createTestApp } from './test-app';
import { seedTestDatabase } from './test-db';

describe('ORGATEX_GATEWAY over the real HTTP training contract (AC6, SC-1)', () => {
  let app: INestApplication;
  let gateway: OrgatexGateway;

  beforeAll(async () => {
    await seedTestDatabase();
    app = await createTestApp();
    await app.listen(0);
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    // Same adapter class the DI container binds, pointed at this test server's random port.
    gateway = new DummyOrgatexAdapter({
      baseUrl: `http://127.0.0.1:${port}/api`,
      timeoutMs: 2000,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('binds ORGATEX_GATEWAY to DummyOrgatexAdapter configured from ORGATEX_BASE_URL', () => {
    expect(app.get(ORGATEX_GATEWAY)).toBeInstanceOf(DummyOrgatexAdapter);
    expect(app.get(DUMMY_ORGATEX_ADAPTER_OPTIONS)).toEqual({
      baseUrl: process.env.ORGATEX_BASE_URL,
      timeoutMs: 2000,
    });
  });

  it('reads the STN-01 queue', async () => {
    const batches = await gateway.listBatches('STN-01');
    expect(batches.map((b) => b.batchId)).toEqual(['B-24187', 'B-24188', 'B-24190', 'B-24191']);
  });

  it('reads the B-24187 header and recipe', async () => {
    const batch = await gateway.getBatch('B-24187');
    expect(batch).toMatchObject({ orderNo: 'SO-9931', machine: 'JET-04', status: 'RELEASED' });

    const recipe = await gateway.getRecipe('B-24187');
    expect(recipe.items).toHaveLength(5);
    expect(recipe.items[2]).toMatchObject({ dyestuffCode: 'DYE-4471', targetMg: 94000 });
  });

  it('maps a 404 from the dummy to BATCH_NOT_FOUND', async () => {
    await expect(gateway.getBatch('B-00000')).rejects.toMatchObject({
      code: 'BATCH_NOT_FOUND',
      details: { batchId: 'B-00000' },
    });
  });

  it('maps an unreachable OrgaTEX to ORGATEX_UNAVAILABLE', async () => {
    const offline = new DummyOrgatexAdapter({ baseUrl: 'http://127.0.0.1:9/api', timeoutMs: 500 });
    const error: unknown = await offline.listBatches('STN-01').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('ORGATEX_UNAVAILABLE');
    expect((error as DomainError).httpStatus).toBe(503);
  });
});
