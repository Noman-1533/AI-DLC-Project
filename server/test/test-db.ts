import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { loadContainerMaster } from '../src/modules/batches/infrastructure/container-master.loader';
import { loadScenario } from '../src/modules/dummy-orgatex/infrastructure/scenario-loader';
import { loadOperatorMaster } from '../src/modules/weighing/infrastructure/operator-master.loader';
import { ScryptPinHasher } from '../src/modules/weighing/infrastructure/scrypt-pin-hasher';
import { loadSupervisorMaster } from '../src/modules/weighing/infrastructure/supervisor-master.loader';
import { readScenario, TrainingScenario } from '../src/shared/training-scenario/training-scenario';

/** Runs `fn` with a Prisma client on `weighingms_test` (refuses any other database). */
export async function withTestPrisma<T>(fn: (prisma: PrismaClient) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString?.includes('weighingms_test')) {
    throw new Error('Refusing to touch the database: DATABASE_URL is not the test database');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    return await fn(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

/** Loads a scenario (default: the real seed file) into `weighingms_test`. */
export async function seedTestDatabase(scenario: TrainingScenario = readScenario()): Promise<void> {
  await withTestPrisma((prisma) => loadScenario(prisma, scenario));
}

/** Loads the WeighingMS container master (default: from the real seed file) into `weighingms_test`. */
export async function seedContainerMaster(
  scenario: TrainingScenario = readScenario(),
): Promise<void> {
  await withTestPrisma((prisma) => loadContainerMaster(prisma, scenario));
}

/** DB assertion helper: stored consumption postings (and their lines) for one batch. */
export async function countPostings(batchId: string): Promise<{ postings: number; lines: number }> {
  return withTestPrisma(async (prisma) => ({
    postings: await prisma.orgatexConsumptionPosting.count({ where: { batchId } }),
    lines: await prisma.orgatexConsumptionLine.count({ where: { posting: { batchId } } }),
  }));
}

/**
 * Empties the weighing-session tables (sessions, components, records, audit events) and reloads the
 * seeded operators, so every API test starts with no sessions. Test database only. TRUNCATE, not
 * DELETE: records and audit events are insert-only and their trigger refuses a DELETE (ADR-004).
 */
export async function resetWeighingSessions(): Promise<void> {
  await withTestPrisma(async (prisma) => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE "weighingms"."weighing_record", "weighingms"."audit_event", ' +
        '"weighingms"."session_component", "weighingms"."weighing_session"',
    );
    await prisma.operator.deleteMany({ where: { operatorId: { not: 'OP-01' } } });
    await loadOperatorMaster(prisma, readScenario());
    await prisma.supervisor.deleteMany({ where: { supervisorId: { not: 'SUP-01' } } });
    await loadSupervisorMaster(prisma, readScenario());
  });
}

/** Adds a test-only operator (model decision 1: the training seed has only R. Karim). */
export async function addTestOperator(operatorId: string, name: string): Promise<void> {
  await withTestPrisma(async (prisma) => {
    await prisma.operator.create({ data: { operatorId, name, shift: 'Shift B' } });
  });
}

/** Marks session components CONFIRMED directly (model decision 5: confirm arrives in bolt 010). */
export async function confirmComponents(sessionId: string, seqs: number[]): Promise<void> {
  await withTestPrisma(async (prisma) => {
    await prisma.sessionComponent.updateMany({
      where: { sessionId, seq: { in: seqs } },
      data: { state: 'CONFIRMED' },
    });
  });
}

/**
 * Sets a session's status directly. COMPLETE also sets what the completion CHECK requires
 * (completion time, an Idempotency-Key, a PENDING write-back; bolt 014).
 */
export async function setSessionStatus(
  sessionId: string,
  status: 'ACTIVE' | 'COMPLETE',
): Promise<void> {
  await withTestPrisma(async (prisma) => {
    await prisma.weighingSession.update({
      where: { sessionId },
      data:
        status === 'COMPLETE'
          ? {
              status,
              completedAt: new Date(),
              idempotencyKey: randomUUID(),
              writeBackStatus: 'PENDING',
            }
          : { status },
    });
  });
}

/** A session's audit events, oldest first (event type and operator). */
export async function listAuditEvents(
  sessionId: string,
): Promise<{ type: string; operatorId: string; payload: unknown }[]> {
  return withTestPrisma((prisma) =>
    prisma.auditEvent.findMany({
      where: { sessionId },
      orderBy: [{ at: 'asc' }, { recordedOrder: 'asc' }],
      select: { type: true, operatorId: true, payload: true },
    }),
  );
}

/** A session's WeighingRecords, by seq (bolt 010). */
export async function listRecords(sessionId: string) {
  return withTestPrisma((prisma) =>
    prisma.weighingRecord.findMany({ where: { sessionId }, orderBy: { seq: 'asc' } }),
  );
}

/**
 * Adds a test-only supervisor with the PIN given, stored hashed like the seed (bolt 012). Tests
 * generate their PIN per run, so no PIN is written in the test code.
 */
export async function addTestSupervisor(
  supervisorId: string,
  name: string,
  pin: string,
): Promise<void> {
  const pinHash = await new ScryptPinHasher().hash(pin);
  await withTestPrisma(async (prisma) => {
    await prisma.supervisor.create({ data: { supervisorId, name, pinHash } });
  });
}

/**
 * Confirms components WITH their records (bolt 014): for each seq, a WeighingRecord with the
 * session's snapshots and the actual weight given, and the component CONFIRMED. Unlike
 * `confirmComponents`, this leaves what completion and the write-back read. Test database only.
 */
export async function confirmWithRecords(
  sessionId: string,
  actuals: Record<number, number>,
): Promise<void> {
  await withTestPrisma(async (prisma) => {
    const session = await prisma.weighingSession.findUniqueOrThrow({
      where: { sessionId },
      include: { components: true },
    });
    const at = new Date();
    for (const [seqText, actualMg] of Object.entries(actuals)) {
      const c = session.components.find((x) => x.seq === Number(seqText))!;
      await prisma.weighingRecord.create({
        data: {
          sessionId,
          seq: c.seq,
          batchId: session.batchId,
          dyestuffCode: c.dyestuffCode,
          name: c.name,
          lotNo: c.lotNo,
          containerId: c.containerId ?? 'NONE',
          tareMg: c.tareMg ?? 0,
          scaleId: c.scaleId,
          actualMg,
          targetMg: c.targetMg,
          tolMinMg: c.targetMg - c.toleranceMg,
          tolMaxMg: c.targetMg + c.toleranceMg,
          result: 'IN_TOLERANCE',
          stable: true,
          operatorId: session.operatorId,
          confirmedAt: at,
        },
      });
      await prisma.sessionComponent.update({
        where: { sessionId_seq: { sessionId, seq: c.seq } },
        data: { state: 'CONFIRMED', actualMg, confirmedAt: at },
      });
    }
  });
}
