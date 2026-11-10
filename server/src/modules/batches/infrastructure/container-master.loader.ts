import type { PrismaClient } from '../../../generated/prisma/client';
import type { TrainingScenario } from '../../../shared/training-scenario/training-scenario';

/**
 * Idempotent load of WeighingMS's container + tare master from the scenario's `weighingms`
 * section (plan decision 3): replaces every container and assignment in one transaction. Used by
 * `npm run db:seed`, so changing a tare in the file and re-seeding needs no code change (NFR-15).
 */
export async function loadContainerMaster(
  prisma: PrismaClient,
  scenario: TrainingScenario,
): Promise<void> {
  const { containers, containerAssignments } = scenario.weighingms;
  await prisma.$transaction([
    prisma.containerAssignment.deleteMany(),
    prisma.container.deleteMany(),
    prisma.container.createMany({ data: containers }),
    prisma.containerAssignment.createMany({ data: containerAssignments }),
  ]);
}
