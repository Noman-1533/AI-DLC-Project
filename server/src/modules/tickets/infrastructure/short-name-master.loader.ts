import type { PrismaClient } from '../../../generated/prisma/client';
import type { TrainingScenario } from '../../../shared/training-scenario/training-scenario';

/**
 * Idempotent load of the ticket short names (bolt 015, plan decision 3) from the scenario's
 * `weighingms.ticketShortNames`: the table becomes exactly the listed entries.
 */
export async function loadTicketShortNames(
  prisma: PrismaClient,
  scenario: TrainingScenario,
): Promise<void> {
  const names = scenario.weighingms.ticketShortNames ?? [];
  await prisma.$transaction([
    prisma.ticketShortName.deleteMany({
      where: { dyestuffCode: { notIn: names.map((n) => n.dyestuffCode) } },
    }),
    ...names.map((n) =>
      prisma.ticketShortName.upsert({
        where: { dyestuffCode: n.dyestuffCode },
        create: { dyestuffCode: n.dyestuffCode, shortName: n.shortName },
        update: { shortName: n.shortName },
      }),
    ),
  ]);
}
