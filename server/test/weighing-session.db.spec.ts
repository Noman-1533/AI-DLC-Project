import { randomUUID } from 'node:crypto';
import { resetWeighingSessions, withTestPrisma } from './test-db';

/**
 * ADR-002 guard: the partial unique index `weighing_session_one_active_per_batch` is hand-written
 * SQL in the migration. If a squash or a regenerated migration drops it, this test fails.
 */
describe('weighing_session: at most one ACTIVE session per batch (database level, ADR-002)', () => {
  const session = (batchId: string, status: 'ACTIVE' | 'COMPLETE') => ({
    sessionId: randomUUID(),
    batchId,
    operatorId: 'OP-01',
    status,
    orderNo: 'SO-T',
    machine: 'M',
    shade: 'S',
    startedAt: new Date(),
    // A COMPLETE session carries its completion (CHECK weighing_session_completion, bolt 014).
    ...(status === 'COMPLETE'
      ? {
          completedAt: new Date(),
          idempotencyKey: randomUUID(),
          writeBackStatus: 'PENDING' as const,
        }
      : {}),
  });

  beforeEach(resetWeighingSessions);
  afterAll(resetWeighingSessions);

  it('refuses a second ACTIVE session for the same batch', async () => {
    await withTestPrisma(async (prisma) => {
      await prisma.weighingSession.create({ data: session('B-DB-1', 'ACTIVE') });
      await expect(
        prisma.weighingSession.create({ data: session('B-DB-1', 'ACTIVE') }),
      ).rejects.toMatchObject({ code: 'P2002' });
      expect(await prisma.weighingSession.count({ where: { batchId: 'B-DB-1' } })).toBe(1);
    });
  });

  it('allows any number of COMPLETE sessions next to one ACTIVE, and other batches freely', async () => {
    await withTestPrisma(async (prisma) => {
      await prisma.weighingSession.createMany({
        data: [
          session('B-DB-2', 'COMPLETE'),
          session('B-DB-2', 'COMPLETE'),
          session('B-DB-2', 'ACTIVE'),
          session('B-DB-3', 'ACTIVE'),
        ],
      });
      expect(
        await prisma.weighingSession.count({ where: { batchId: { in: ['B-DB-2', 'B-DB-3'] } } }),
      ).toBe(4);
    });
  });
});
