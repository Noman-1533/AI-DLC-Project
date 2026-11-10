import type { PrismaClient } from '../../../generated/prisma/client';
import type { TrainingScenario } from '../../../shared/training-scenario/training-scenario';

/**
 * Idempotent load of the operator list (D-12) from the scenario's `weighingms.operators`. Upserts
 * every listed operator and removes the others that no session refers to, so re-seeding never
 * breaks a session that is already recorded.
 */
export async function loadOperatorMaster(
  prisma: PrismaClient,
  scenario: TrainingScenario,
): Promise<void> {
  const operators = scenario.weighingms.operators ?? [];
  await prisma.$transaction([
    ...operators.map((o) =>
      prisma.operator.upsert({
        where: { operatorId: o.operatorId },
        create: o,
        update: { name: o.name, shift: o.shift, isDefault: o.isDefault },
      }),
    ),
    prisma.operator.deleteMany({
      where: { operatorId: { notIn: operators.map((o) => o.operatorId) }, sessions: { none: {} } },
    }),
  ]);
}
