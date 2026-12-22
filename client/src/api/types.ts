/** Response types of the WeighingMS station API (mirrors the server DTOs; see /api/docs). */

export type BatchStatus = 'QUEUED' | 'RELEASED' | 'WEIGHING' | 'WEIGHED' | 'CANCELLED';

export interface QueueItem {
  batchId: string;
  orderNo: string;
  machine: string;
  fabric: string;
  shade: string;
  componentCount: number;
  status: BatchStatus;
  isSelectable: boolean;
  isResumable: boolean;
}

export interface StationQueue {
  stationId: string;
  receivedAt: string;
  items: QueueItem[];
}

export interface Operator {
  operatorId: string;
  name: string;
  shift: string;
  isDefault: boolean;
}

export interface DeviceStatus {
  state: 'online' | 'offline';
  errorCode: string | null;
  checkedAt: string;
}

export interface StationStatus {
  scale3kg: DeviceStatus;
  scale32kg: DeviceStatus;
  scanner: DeviceStatus;
  printer: DeviceStatus;
  orgatex: DeviceStatus;
}

export type DeviceKey = keyof StationStatus;

export interface SessionComponent {
  seq: number;
  dyestuffCode: string;
  name: string;
  uom: string;
  lotNo: string;
  containerId: string | null;
  tareMg: number | null;
  targetMg: number;
  toleranceMg: number;
  minMg: number;
  maxMg: number;
  scale: { scaleId: string; label: string; uom: string };
  state: 'PENDING' | 'ACTIVE' | 'CONFIRMED';
  /** Recipe colour; null for sessions started before bolt 010. */
  colour: string | null;
  /** The confirmed net weight ("✓ 1241.5"); null until CONFIRMED. */
  actualMg: number | null;
  verification: Verification;
}

/** The active component's identity after the last verify scan (story 004/005). */
export interface Verification {
  state: 'UNVERIFIED' | 'VERIFIED' | 'MISMATCH';
  scannedCode: string | null;
  at: string | null;
}

export interface SessionView {
  sessionId: string;
  batchId: string;
  status: 'ACTIVE' | 'COMPLETE';
  isResume: boolean;
  batch: { batchId: string; orderNo: string; machine: string; shade: string };
  operator: { operatorId: string; name: string; shift: string };
  startedAt: string;
  activeSeq: number | null;
  components: SessionComponent[];
}

export type WeightZone = 'UNDER' | 'NEAR' | 'OK' | 'OVER';

export type BlockedBy =
  | 'SCALE_OFFLINE'
  | 'CONTAINER_MISSING'
  | 'IDENTITY_MISMATCH'
  | 'IDENTITY_NOT_VERIFIED'
  | 'OUT_OF_RANGE'
  | 'UNDER_TOLERANCE'
  | 'OVER_TOLERANCE';

/** The server's verdict on the latest reading (story 004/003); the UI renders it as-is. */
export interface Evaluation {
  zone: WeightZone | null;
  remainingMg: number;
  barMaxMg: number;
  fillMg: number;
  targetMg: number;
  minMg: number;
  maxMg: number;
  surplusMg: number;
  canConfirm: boolean;
  blockedBy: BlockedBy | null;
}

/** GET /api/station/sessions/{id}/live (~10 Hz). An offline scale is a state here (ADR-001). */
export interface LiveView {
  sessionId: string;
  activeSeq: number;
  verification: Verification;
  scale: {
    scaleId: string;
    label: string | null;
    uom: string | null;
    capacityMg: number | null;
    online: boolean;
    errorCode: string | null;
  };
  reading: { weightMg: number; stable: boolean; at: string } | null;
  evaluation: Evaluation;
}

export interface RecipeLine {
  seq: number;
  dyestuffCode: string;
  name: string;
  colour: string;
  targetMg: number;
  toleranceMg: number;
  uom: string;
}

export interface StationRecipe {
  batchId: string;
  shade: string;
  componentCount: number;
  items: RecipeLine[];
}

/** Training only (`/api/_sim`): the devices the panel can switch off. */
export type SimDevice = 'scale-3kg' | 'scale-32kg' | 'scanner' | 'printer' | 'orgatex';
export type SimFaults = Record<SimDevice, boolean>;

/** Every component is CONFIRMED (bolt 010): the live view has nothing to read. */
export interface LiveViewDone {
  sessionId: string;
  activeSeq: null;
  verification: null;
  scale: null;
  reading: null;
  evaluation: null;
}

/** The automatic tare of the component that became ACTIVE (start, resume, after a confirm). */
export interface TareOutcome {
  seq: number;
  scaleId: string;
  ok: boolean;
  errorCode?: string;
}

export interface StartSessionResult extends SessionView {
  tare: TareOutcome | null;
}

export interface RetareResult {
  seq: number;
  scaleId: string;
  reading: { weightMg: number; stable: boolean; at: string };
}

export interface VerifyResult {
  outcome: 'VERIFIED' | 'MISMATCH' | 'NOT_A_DYESTUFF_CODE';
  scannedCode: string;
  expectedCode: string;
  verification: Verification;
}

/** The insert-only record of one confirmed component (story 004/006). */
export interface WeighingRecord {
  recordId: string;
  sessionId: string;
  batchId: string;
  seq: number;
  dyestuffCode: string;
  name: string;
  lotNo: string;
  containerId: string;
  tareMg: number;
  scaleId: string;
  actualMg: number;
  targetMg: number;
  tolMinMg: number;
  tolMaxMg: number;
  result: 'IN_TOLERANCE';
  stable: boolean;
  operator: { operatorId: string; name: string; shift: string };
  confirmedAt: string;
}

export interface ConfirmResult {
  record: WeighingRecord;
  session: SessionView;
  /** The next component's tare; null after the last component. */
  nextTare: TareOutcome | null;
}

export interface QuitResult {
  seq: number;
  /** The weight discarded; null when the scale did not answer. */
  discardedMg: number | null;
  session: SessionView;
}
