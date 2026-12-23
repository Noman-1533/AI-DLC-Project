import { resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '../src/generated/prisma/client';
import { loadContainerMaster } from '../src/modules/batches/infrastructure/container-master.loader';
import { loadScenario } from '../src/modules/dummy-orgatex/infrastructure/scenario-loader';
import { loadOperatorMaster } from '../src/modules/weighing/infrastructure/operator-master.loader';
import { loadTicketShortNames } from '../src/modules/tickets/infrastructure/short-name-master.loader';
import { loadSupervisorMaster } from '../src/modules/weighing/infrastructure/supervisor-master.loader';
import { readScenario, SCENARIO_FILE } from '../src/shared/training-scenario/training-scenario';

/** `npm run db:seed` - loads prisma/seed/training-scenario.json into the database. */
async function main(): Promise<void> {
  loadEnv({ path: resolve(__dirname, '..', '..', '.env'), quiet: true });
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  const logger = new Logger('Seed');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const scenario = readScenario();
    await loadScenario(prisma, scenario);
    await loadContainerMaster(prisma, scenario);
    await loadOperatorMaster(prisma, scenario);
    await loadSupervisorMaster(prisma, scenario);
    await loadTicketShortNames(prisma, scenario);
    const components = scenario.orgatex.batches.reduce((n, b) => n + b.recipe.length, 0);
    logger.log(
      `Loaded ${SCENARIO_FILE}: ${scenario.orgatex.batches.length} batches, ${components} recipe components, ` +
        `${scenario.weighingms.containers.length} containers, ` +
        `${scenario.weighingms.containerAssignments.length} container assignments, ` +
        `${scenario.weighingms.operators.length} operator(s), ` +
        `${scenario.weighingms.supervisors?.length ?? 0} supervisor(s), ` +
        `${scenario.weighingms.ticketShortNames?.length ?? 0} ticket short name(s)`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  new Logger('Seed').error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
