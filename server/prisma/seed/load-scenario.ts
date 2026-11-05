import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PrismaClient } from '../../src/generated/prisma/client';

/** Path of THE single training-scenario source (DB-2). */
export const SCENARIO_FILE = join(__dirname, 'training-scenario.json');

type BatchStatus = 'QUEUED' | 'RELEASED' | 'WEIGHING' | 'WEIGHED' | 'CANCELLED';

export interface ScenarioRecipeComponent {
  seq: number;
  dyestuffCode: string;
  name: string;
  colour: string;
  targetMg: number;
  toleranceMg: number;
  uom: 'g' | 'kg';
  lotNo: string;
}

export interface ScenarioBatch {
  batchId: string;
  orderNo: string;
  machine: string;
  fabric: string;
  fabricWeightMg: number;
  shade: string;
  status: BatchStatus;
  stationId: string;
  releasedAt: string | null;
  note?: string;
  recipe: ScenarioRecipeComponent[];
}

export interface TrainingScenario {
  scenario: string;
  version: number;
  orgatex: { batches: ScenarioBatch[] };
}

export function readScenario(file: string = SCENARIO_FILE): TrainingScenario {
  const scenario = JSON.parse(readFileSync(file, 'utf8')) as TrainingScenario;
  assertValidScenario(scenario);
  return scenario;
}

/** Rejects malformed data early: quantities must be integer milligrams (NFR-6). */
export function assertValidScenario(scenario: TrainingScenario): void {
  const ids = new Set<string>();
  for (const batch of scenario.orgatex?.batches ?? []) {
    if (ids.has(batch.batchId)) throw new Error(`Duplicate batchId ${batch.batchId}`);
    ids.add(batch.batchId);
    assertIntMg(batch.fabricWeightMg, `${batch.batchId}.fabricWeightMg`);
    batch.recipe.forEach((c, i) => {
      if (c.seq !== i + 1) throw new Error(`${batch.batchId}: recipe seq must be 1..n in order`);
      assertIntMg(c.targetMg, `${batch.batchId}#${c.seq}.targetMg`);
      assertIntMg(c.toleranceMg, `${batch.batchId}#${c.seq}.toleranceMg`);
    });
  }
}

function assertIntMg(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer (milligrams)`);
  }
}

/**
 * Idempotent load of the Dummy OrgaTEX data: clears the `orgatex` tables, then inserts the
 * scenario in one transaction. Queue order is the order of the batches in the file.
 */
export async function loadScenario(
  prisma: PrismaClient,
  scenario: TrainingScenario,
): Promise<void> {
  const batches = scenario.orgatex.batches;
  await prisma.$transaction([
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
