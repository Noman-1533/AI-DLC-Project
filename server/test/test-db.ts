import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { loadScenario, readScenario, TrainingScenario } from '../prisma/seed/load-scenario';

/** Loads a scenario (default: the real seed file) into `weighingms_test`. */
export async function seedTestDatabase(scenario: TrainingScenario = readScenario()): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString?.includes('weighingms_test')) {
    throw new Error('Refusing to seed: DATABASE_URL is not the test database');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await loadScenario(prisma, scenario);
  } finally {
    await prisma.$disconnect();
  }
}
