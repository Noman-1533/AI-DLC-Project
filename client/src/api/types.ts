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
