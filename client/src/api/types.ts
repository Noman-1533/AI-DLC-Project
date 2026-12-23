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
  /** IN_TOLERANCE or OVERRIDDEN once confirmed (bolt 012); null before. */
  result: 'IN_TOLERANCE' | 'OVERRIDDEN' | null;
  overrideRequest: OverrideRequest | null;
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
  /** Set when COMPLETE (bolt 014). */
  completedAt?: string | null;
  /** The OrgaTEX write-back; null until COMPLETE (bolt 014). */
  writeBack?: WriteBackView | null;
}

/** The OrgaTEX write-back of a completed batch (story 004/011, ADR-006). */
export interface WriteBackView {
  status: 'PENDING' | 'CONFIRMED';
  idempotencyKey: string;
  attempts: number;
  lastAttemptAt: string | null;
  /** Why the last attempt failed (e.g. ORGATEX_UNAVAILABLE); null after success. */
  lastErrorCode: string | null;
  postingId: string | null;
  /** OrgaTEX's receivedAt: "Written to OrgaTEX · CONFIRMED hh:mm:ss" (FR-17 AC4). */
  confirmedAt: string | null;
}

/** The completion summary (story 004/010, FR-16) and the write-back state. */
export interface CompletionView {
  sessionId: string;
  batchId: string;
  summary: {
    componentsWeighed: number;
    componentCount: number;
    allWithinTolerance: boolean;
    totalDispensedMg: number;
    startedAt: string;
    completedAt: string;
    elapsedMs: number;
    operator: { operatorId: string; name: string; shift: string };
  };
  writeBack: WriteBackView;
}

/** The composed weighing ticket (story 005/001, bolt 015). */
export interface TicketView {
  sessionId: string;
  batchId: string;
  header: string;
  /** 32-column text lines, composed by the server from the stored records. */
  lines: string[];
  /** The server's Code 128 of the batch id; `svg` is drawn as an image (plan decision 5). */
  barcode: { symbology: 'CODE128'; data: string; svg: string };
  /** Successful prints so far: the next print is a reprint when count > 0 (story 005/003). */
  printed: { count: number; lastTicketId: string | null; lastPrintedAt: string | null };
}

/** The answer to Print ticket (stories 005/002, 005/003). */
export interface PrintResult {
  ticketId: string;
  receivedAt: string;
  reprint: boolean;
  content: string;
  /** The ticket as printed (with the REPRINT line for a reprint). */
  ticket: TicketView;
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
  /** Surplus in tenths of a percent of the target (26 = 2.6 %); 0 unless OVER (ADR-005). */
  surplusPctTenths: number;
  canConfirm: boolean;
  blockedBy: BlockedBy | null;
  /** What the operator can do while OVER; empty otherwise. */
  recoveryActions: RecoveryAction[];
  /** A supervisor override could confirm this reading (both sides of the band). */
  overrideAvailable: boolean;
}

export type RecoveryAction = 'REMOVE_MATERIAL' | 'RETARE' | 'QUIT' | 'SUPERVISOR_OVERRIDE';

/** "OVERRIDE REQUESTED — AWAITING SUPERVISOR" while set (story 004/009 AC6). */
export interface OverrideRequest {
  requestedAt: string;
  operatorId: string;
}

/** GET /api/station/sessions/{id}/live (~10 Hz). An offline scale is a state here (ADR-001). */
export interface LiveView {
  sessionId: string;
  activeSeq: number;
  verification: Verification;
  overrideRequest: OverrideRequest | null;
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
  overrideRequest: null;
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
  result: 'IN_TOLERANCE' | 'OVERRIDDEN';
  /** OVERRIDDEN only. */
  supervisor: { supervisorId: string; name: string } | null;
  overrideReason: string | null;
  stable: boolean;
  operator: { operatorId: string; name: string; shift: string };
  confirmedAt: string;
}

export interface ConfirmResult {
  record: WeighingRecord;
  session: SessionView;
  /** The next component's tare; null after the last component. */
  nextTare: TareOutcome | null;
  /** Set when this confirmation completed the batch (bolt 014): V3 opens with it. */
  completion?: CompletionView | null;
}

export interface QuitResult {
  seq: number;
  /** The weight discarded; null when the scale did not answer. */
  discardedMg: number | null;
  session: SessionView;
}

/** A supervisor for the override dialog (bolt 012): never a PIN or hash. */
export interface Supervisor {
  supervisorId: string;
  name: string;
  isDefault: boolean;
}

export interface OverrideRequestResult {
  seq: number;
  overrideRequest: OverrideRequest | null;
  weightMg?: number;
}

/** The override body. The PIN goes straight to the server and is never kept. */
export interface OverrideInput {
  supervisorId: string;
  pin: string;
  reason: string;
}
