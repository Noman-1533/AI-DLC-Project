import type { PrismaClient } from '../../../generated/prisma/client';
import type { TrainingScenario } from '../../../shared/training-scenario/training-scenario';

/**
 * Idempotent load of the supervisors (D-12, bolt 012) from the scenario's `weighingms.supervisors`:
 * id, name, default flag and the PIN's scrypt hash (never a PIN). Removes the others that no
 * record refers to, so re-seeding never breaks a recorded override.
 */
export async function loadSupervisorMaster(
  prisma: PrismaClient,
  scenario: TrainingScenario,
): Promise<void> {
  const supervisors = scenario.weighingms.supervisors ?? [];
  await prisma.$transaction([
    ...supervisors.map((s) => {
      const data = {
        supervisorId: s.supervisorId,
        name: s.name,
        pinHash: s.pinHash,
        isDefault: s.isDefault,
      };
      return prisma.supervisor.upsert({
        where: { supervisorId: s.supervisorId },
        create: data,
        update: { name: s.name, pinHash: s.pinHash, isDefault: s.isDefault },
      });
    }),
    prisma.supervisor.deleteMany({
      where: {
        supervisorId: { notIn: supervisors.map((s) => s.supervisorId) },
        records: { none: {} },
      },
    }),
  ]);
}
