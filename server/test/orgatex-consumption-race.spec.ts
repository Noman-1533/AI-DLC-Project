import { INestApplication } from '@nestjs/common';
import { DummyOrgatexService } from '../src/modules/dummy-orgatex/application/dummy-orgatex.service';
import type { ConsumptionRequestDto } from '../src/modules/dummy-orgatex/dto/consumption.dto';
import {
  BatchNotPostableError,
  DuplicateIdempotencyKeyError,
  OrgatexRepository,
} from '../src/modules/dummy-orgatex/infrastructure/orgatex.repository';
import { createTestApp } from './test-app';
import { countPostings, seedTestDatabase, withTestPrisma } from './test-db';

/**
 * Exactly-once under real concurrency (NFR-5). These call the service and repository directly,
 * so several transactions really overlap on the same batch row in PostgreSQL.
 */
const request: ConsumptionRequestDto = {
  sessionId: 'SES-RACE',
  operator: 'R. Karim',
  completedAt: '2026-11-05T07:40:00.000Z',
  lines: [
    {
      seq: 1,
      dyestuffCode: 'DYE-1180',
      lotNo: '2026-0341',
      targetMg: 1240000,
      actualMg: 1240500,
      uom: 'g',
      scaleId: 'scale-3kg',
      result: 'IN_TOLERANCE',
    },
  ],
};

describe('consumption posting under concurrency (story 002 AC3, NFR-5)', () => {
  let app: INestApplication;
  let service: DummyOrgatexService;
  let repository: OrgatexRepository;

  const newPosting = (idempotencyKey: string) => ({
    batchId: 'B-24187',
    idempotencyKey,
    requestHash: 'hash',
    sessionId: 'SES-RACE',
    operator: 'R. Karim',
    completedAt: new Date(request.completedAt),
    receivedAt: new Date(),
    lines: request.lines,
  });

  beforeAll(async () => {
    app = await createTestApp();
    service = app.get(DummyOrgatexService);
    repository = app.get(OrgatexRepository);
  });
  beforeEach(async () => {
    await seedTestDatabase();
  });
  afterAll(async () => {
    await app.close();
  });

  it('8 simultaneous posts with one key: all get the same receipt, one posting is stored', async () => {
    const receipts = await Promise.all(
      Array.from({ length: 8 }, () => service.postConsumption('B-24187', 'SES-RACE', request)),
    );
    expect(new Set(receipts.map((r) => r.postingId)).size).toBe(1);
    expect(receipts.every((r) => r.receivedAt === receipts[0].receivedAt)).toBe(true);
    expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 1 });
  });

  it('8 simultaneous posts with different keys: one wins, the rest get BATCH_ALREADY_WEIGHED', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => service.postConsumption('B-24187', `SES-${i}`, request)),
    );
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const codes = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => (r.reason as { code?: string }).code);
    expect(fulfilled).toHaveLength(1);
    expect(codes).toEqual(Array(7).fill('BATCH_ALREADY_WEIGHED'));
    expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 1 });
  });

  it('repository: a second store on a WEIGHED batch raises BatchNotPostableError and rolls back', async () => {
    await repository.createPostingAndMarkWeighed(newPosting('K-1'));
    await expect(repository.createPostingAndMarkWeighed(newPosting('K-2'))).rejects.toBeInstanceOf(
      BatchNotPostableError,
    );
    expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 1 });
  });

  it('repository: a duplicate (batch, key) raises DuplicateIdempotencyKeyError and rolls back', async () => {
    await repository.createPostingAndMarkWeighed(newPosting('K-1'));
    // Put the batch back so only the unique key can stop the second insert.
    await withTestPrisma((prisma) =>
      prisma.orgatexBatch.update({ where: { batchId: 'B-24187' }, data: { status: 'RELEASED' } }),
    );
    await expect(repository.createPostingAndMarkWeighed(newPosting('K-1'))).rejects.toBeInstanceOf(
      DuplicateIdempotencyKeyError,
    );
    expect(await countPostings('B-24187')).toEqual({ postings: 1, lines: 1 });
    // The rollback also undid the WEIGHED transition of the failed attempt.
    const batch = await withTestPrisma((prisma) =>
      prisma.orgatexBatch.findUniqueOrThrow({ where: { batchId: 'B-24187' } }),
    );
    expect(batch.status).toBe('RELEASED');
  });

  it('repository: unexpected database errors are rethrown unchanged', async () => {
    // An invalid enum value: Prisma rejects it, but it is not a unique-key conflict.
    const broken = { ...newPosting('K-1'), lines: [{ ...request.lines[0], uom: 'lb' as never }] };
    const error: unknown = await repository
      .createPostingAndMarkWeighed(broken)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(DuplicateIdempotencyKeyError);
    expect(error).not.toBeInstanceOf(BatchNotPostableError);
    expect(await countPostings('B-24187')).toEqual({ postings: 0, lines: 0 });
  });
});
