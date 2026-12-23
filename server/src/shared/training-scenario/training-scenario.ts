import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Path of THE single training-scenario source (DB-2): server/prisma/seed/training-scenario.json.
 * Resolves the same from src/ (tests, seed CLI) and from dist/ (built server).
 * Every dummy reads its part of the scenario from here; none of them imports another.
 */
export const SCENARIO_FILE = join(
  __dirname,
  '..',
  '..',
  '..',
  'prisma',
  'seed',
  'training-scenario.json',
);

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

export const SCALE_CLASSES = ['precision', 'floor'] as const;
export type ScaleClass = (typeof SCALE_CLASSES)[number];

/** A dummy scale (DB-2, DB-4). */
export interface ScenarioScale {
  scaleId: string;
  class: ScaleClass;
  capacityMg: number;
  /** Smallest step the indicator shows; readings are rounded to it. */
  resolutionMg: number;
}

/** A WeighingMS container from the container + tare master (unit 003, D-10). */
export interface ScenarioContainer {
  containerId: string;
  tareMg: number;
  /** The class of scale the container is weighed on. */
  scaleClass: ScaleClass;
}

/** Which container one recipe component (OrgaTEX batch + seq) is weighed into. */
export interface ScenarioContainerAssignment {
  batchId: string;
  seq: number;
  containerId: string;
}

/** A training-grade operator identity (D-12): chosen from this list at session start. */
export interface ScenarioOperator {
  operatorId: string;
  name: string;
  shift: string;
  /** The operator preselected in the picker; exactly one when the list is not empty. */
  isDefault: boolean;
}

/** A supervisor who may authorise an override (D-12, bolt 012). Only the PIN's scrypt hash. */
export interface ScenarioSupervisor {
  supervisorId: string;
  name: string;
  pinHash: string;
  /** Preselected in the override dialog; exactly one when the list is not empty. */
  isDefault: boolean;
}

/** A short name printed on the weighing ticket (bolt 015, plan decision 3). */
export interface ScenarioTicketShortName {
  dyestuffCode: string;
  /** 1-11 characters: the ticket's component column (plan decision 4). */
  shortName: string;
}

export interface TrainingScenario {
  scenario: string;
  version: number;
  orgatex: { batches: ScenarioBatch[] };
  devices: { scales: ScenarioScale[] };
  /** WeighingMS-owned master data (not a dummy): containers and their assignments. */
  weighingms: {
    operators: ScenarioOperator[];
    supervisors?: ScenarioSupervisor[];
    ticketShortNames?: ScenarioTicketShortName[];
    containers: ScenarioContainer[];
    containerAssignments: ScenarioContainerAssignment[];
  };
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

  const scaleIds = new Set<string>();
  for (const scale of scenario.devices?.scales ?? []) {
    if (scaleIds.has(scale.scaleId)) throw new Error(`Duplicate scaleId ${scale.scaleId}`);
    scaleIds.add(scale.scaleId);
    if (!SCALE_CLASSES.includes(scale.class)) {
      throw new Error(`${scale.scaleId}.class must be one of ${SCALE_CLASSES.join(', ')}`);
    }
    assertIntMg(scale.capacityMg, `${scale.scaleId}.capacityMg`);
    assertIntMg(scale.resolutionMg, `${scale.scaleId}.resolutionMg`);
    if (scale.resolutionMg === 0 || scale.capacityMg === 0) {
      throw new Error(`${scale.scaleId}: capacity and resolution must be positive`);
    }
  }

  const operators = scenario.weighingms?.operators ?? [];
  const operatorIds = new Set<string>();
  for (const operator of operators) {
    if (operatorIds.has(operator.operatorId)) {
      throw new Error(`Duplicate operatorId ${operator.operatorId}`);
    }
    operatorIds.add(operator.operatorId);
    if (!operator.name?.trim() || !operator.shift?.trim()) {
      throw new Error(`${operator.operatorId}: name and shift are required`);
    }
  }
  if (operators.length > 0 && operators.filter((o) => o.isDefault === true).length !== 1) {
    throw new Error('Exactly one operator must be the default (isDefault: true)');
  }

  const supervisors = scenario.weighingms?.supervisors ?? [];
  const supervisorIds = new Set<string>();
  for (const supervisor of supervisors) {
    if (supervisorIds.has(supervisor.supervisorId)) {
      throw new Error(`Duplicate supervisorId ${supervisor.supervisorId}`);
    }
    supervisorIds.add(supervisor.supervisorId);
    if (!supervisor.name?.trim()) throw new Error(`${supervisor.supervisorId}: name is required`);
    if (
      !/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(supervisor.pinHash ?? '')
    ) {
      throw new Error(`${supervisor.supervisorId}: pinHash must be a scrypt hash, never a PIN`);
    }
  }
  if (supervisors.length > 0 && supervisors.filter((s) => s.isDefault === true).length !== 1) {
    throw new Error('Exactly one supervisor must be the default (isDefault: true)');
  }

  const shortNames = new Set<string>();
  for (const s of scenario.weighingms?.ticketShortNames ?? []) {
    if (shortNames.has(s.dyestuffCode)) throw new Error(`Duplicate short name ${s.dyestuffCode}`);
    shortNames.add(s.dyestuffCode);
    if (!/^[\x20-\x7e]{1,11}$/.test(s.shortName ?? '') || s.shortName.trim() !== s.shortName) {
      throw new Error(`${s.dyestuffCode}: shortName must be 1-11 printable ASCII characters`);
    }
  }

  const containerIds = new Set<string>();
  for (const container of scenario.weighingms?.containers ?? []) {
    if (containerIds.has(container.containerId)) {
      throw new Error(`Duplicate containerId ${container.containerId}`);
    }
    containerIds.add(container.containerId);
    assertIntMg(container.tareMg, `${container.containerId}.tareMg`);
    if (!SCALE_CLASSES.includes(container.scaleClass)) {
      throw new Error(
        `${container.containerId}.scaleClass must be one of ${SCALE_CLASSES.join(', ')}`,
      );
    }
  }

  const assigned = new Set<string>();
  for (const a of scenario.weighingms?.containerAssignments ?? []) {
    const key = `${a.batchId}#${a.seq}`;
    if (assigned.has(key)) throw new Error(`Duplicate container assignment ${key}`);
    assigned.add(key);
    if (!containerIds.has(a.containerId)) {
      throw new Error(`${key}: unknown container ${a.containerId}`);
    }
  }
}

function assertIntMg(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer (milligrams)`);
  }
}
