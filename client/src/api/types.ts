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
  'SCALE_OFFLINE' | 'CONTAINER_MISSING' | 'OUT_OF_RANGE' | 'UNDER_TOLERANCE' | 'OVER_TOLERANCE';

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
