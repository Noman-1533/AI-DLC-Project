import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { loadContainerMaster } from '../src/modules/batches/infrastructure/container-master.loader';
import { loadScenario } from '../src/modules/dummy-orgatex/infrastructure/scenario-loader';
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
