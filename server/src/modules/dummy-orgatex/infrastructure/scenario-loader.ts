import type { PrismaClient } from '../../../generated/prisma/client';
import type { TrainingScenario } from '../../../shared/training-scenario/training-scenario';

/**
 * Idempotent load of the Dummy OrgaTEX data: clears every `orgatex` table (including received
 * consumption postings), then inserts the scenario in one transaction. Used by `db:seed`, the
 * test helper and the training reset. Queue order is the order of the batches in the file.
 */
export async function loadScenario(
  prisma: PrismaClient,
  scenario: TrainingScenario,
): Promise<void> {
  const batches = scenario.orgatex.batches;
  await prisma.$transaction([
    prisma.orgatexConsumptionLine.deleteMany(),
    prisma.orgatexConsumptionPosting.deleteMany(),
    prisma.orgatexRecipeComponent.deleteMany(),
    prisma.orgatexBatch.deleteMany(),
    prisma.orgatexBatch.createMany({
      data: batches.map((b, index) => ({
        batchId: b.batchId,
        orderNo: b.orderNo,
        machine: b.machine,
        fabric: b.fabric,
        fabricWeightMg: b.fabricWeightMg,
        shade: b.shade,
        status: b.status,
        stationId: b.stationId,
        queuePosition: index + 1,
        releasedAt: b.releasedAt ? new Date(b.releasedAt) : null,
      })),
    }),
    prisma.orgatexRecipeComponent.createMany({
      data: batches.flatMap((b) => b.recipe.map((c) => ({ batchId: b.batchId, ...c }))),
    }),
  ]);
}
