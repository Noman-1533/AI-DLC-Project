/**
 * Test fixtures shaped like the station API answers (training scenario values).
 * Test-only: the architecture test skips __fixtures__, and no production module imports it.
 */
import type {
  BlockedBy,
  CompletionView,
  LiveView,
  Operator,
  QueueItem,
  SessionComponent,
  SessionView,
  StationQueue,
  StationRecipe,
  StationStatus,
  TicketView,
  Verification,
  WriteBackView,
  WeightZone,
} from '../api/types';

export const OPERATORS: Operator[] = [
  { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A', isDefault: true },
  { operatorId: 'OP-02', name: 'S. Akter', shift: 'Shift B', isDefault: false },
];

const row = (over: Partial<QueueItem> & Pick<QueueItem, 'batchId'>): QueueItem => ({
  orderNo: 'SO-9931',
  machine: 'JET-04',
  fabric: '100% CTN knit · 480 kg',
  shade: 'Teal 4C',
  componentCount: 5,
  status: 'RELEASED',
  isSelectable: true,
  isResumable: false,
  ...over,
});

export const QUEUE: StationQueue = {
  stationId: 'STN-01',
  receivedAt: '2026-11-10T06:12:00.000Z',
  items: [
    row({ batchId: 'B-24187' }),
    row({ batchId: 'B-24188', machine: 'JET-07', fabric: '100% CTN knit · 520 kg' }),
    row({
      batchId: 'B-24190',
      orderNo: 'SO-9944',
      machine: 'JET-02',
      fabric: 'CVC fleece · 310 kg',
      shade: 'Navy 12',
      componentCount: 7,
      status: 'QUEUED',
      isSelectable: false,
    }),
    row({
      batchId: 'B-24191',
      orderNo: 'SO-9947',
      machine: 'WINCH-01',
      fabric: 'Viscose jersey · 190 kg',
      shade: 'Rose 08',
      componentCount: 4,
      status: 'QUEUED',
      isSelectable: false,
    }),
  ],
};

const online = { state: 'online' as const, errorCode: null, checkedAt: '2026-11-10T07:00:00.000Z' };

export const ALL_ONLINE: StationStatus = {
  scale3kg: online,
  scale32kg: online,
  scanner: online,
  printer: online,
  orgatex: online,
};

export const SESSION: SessionView = {
  sessionId: '6f1c3c1e-8a59-4d55-9a0e-6f5d2b8a1c01',
  batchId: 'B-24187',
  status: 'ACTIVE',
  isResume: false,
  batch: { batchId: 'B-24187', orderNo: 'SO-9931', machine: 'JET-04', shade: 'Teal 4C' },
  operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
  startedAt: '2026-11-10T07:00:00.000Z',
  activeSeq: 1,
  components: [
    {
      seq: 1,
      dyestuffCode: 'DYE-4410',
      name: 'Remazol Brill. Blue RSPL',
      uom: 'g',
      lotNo: 'L-1',
      containerId: 'C-09',
      tareMg: 214000,
      targetMg: 1240000,
      toleranceMg: 6000,
      minMg: 1234000,
      maxMg: 1246000,
      scale: { scaleId: 'scale-3kg', label: '3 kg precision', uom: 'g' },
      state: 'ACTIVE',
      colour: null,
      actualMg: null,
      verification: { state: 'UNVERIFIED', scannedCode: null, at: null },
      result: null,
      overrideRequest: null,
    },
  ],
};

const SCALE_3KG = { scaleId: 'scale-3kg', label: '3 kg precision', uom: 'g' };
const SCALE_32KG = { scaleId: 'scale-32kg', label: '32 kg floor', uom: 'kg' };

const line = (
  seq: number,
  dyestuffCode: string,
  name: string,
  lotNo: string,
  containerId: string,
  tareMg: number,
  targetMg: number,
  toleranceMg: number,
  scale: SessionComponent['scale'],
): SessionComponent => ({
  seq,
  dyestuffCode,
  name,
  uom: scale.uom,
  lotNo,
  containerId,
  tareMg,
  targetMg,
  toleranceMg,
  minMg: targetMg - toleranceMg,
  maxMg: targetMg + toleranceMg,
  scale,
  state: 'PENDING',
  colour: null,
  actualMg: null,
  verification: { state: 'UNVERIFIED', scannedCode: null, at: null },
  result: null,
  overrideRequest: null,
});

/** The five Teal 4C components of B-24187 (training-scenario.json), all PENDING. */
export const TEAL_COMPONENTS: SessionComponent[] = [
  line(
    1,
    'DYE-1180',
    'Remazol Brill. Blue RSPL',
    '2026-0341',
    'C-09',
    214000,
    1240000,
    6000,
    SCALE_3KG,
  ),
  line(2, 'DYE-2204', 'Remazol Red RB', '2026-0298', 'C-11', 214000, 386000, 2000, SCALE_3KG),
  line(3, 'DYE-4471', 'Remazol Yellow RGB', '2026-0387', 'C-12', 214000, 94000, 500, SCALE_3KG),
  line(
    4,
    'AUX-0101',
    'Sodium Sulphate',
    '2026-0112',
    'D-03',
    1850000,
    24000000,
    120000,
    SCALE_32KG,
  ),
  line(5, 'AUX-0107', 'Soda Ash', '2026-0155', 'D-05', 1850000, 9600000, 48000, SCALE_32KG),
];

/**
 * B-24187 with `activeSeq` active, the components before it CONFIRMED, the rest PENDING.
 * `activeSeq` 6 means all five confirmed (the server then reports `activeSeq: null`).
 */
export function tealSession(activeSeq: number): SessionView {
  return {
    ...SESSION,
    activeSeq: activeSeq > TEAL_COMPONENTS.length ? null : activeSeq,
    components: TEAL_COMPONENTS.map((c) => ({
      ...c,
      state: c.seq < activeSeq ? 'CONFIRMED' : c.seq === activeSeq ? 'ACTIVE' : 'PENDING',
      // Confirmed components carry the weight the server recorded (here: exactly the target).
      actualMg: c.seq < activeSeq ? c.targetMg : null,
    })),
  };
}

export const TEAL_RECIPE: StationRecipe = {
  batchId: 'B-24187',
  shade: 'Teal 4C',
  componentCount: 5,
  items: [
    {
      seq: 1,
      dyestuffCode: 'DYE-1180',
      name: 'Remazol Brill. Blue RSPL',
      colour: '#1f4fa8',
      targetMg: 1240000,
      toleranceMg: 6000,
      uom: 'g',
    },
    {
      seq: 2,
      dyestuffCode: 'DYE-2204',
      name: 'Remazol Red RB',
      colour: '#b8253a',
      targetMg: 386000,
      toleranceMg: 2000,
      uom: 'g',
    },
    {
      seq: 3,
      dyestuffCode: 'DYE-4471',
      name: 'Remazol Yellow RGB',
      colour: '#d9a520',
      targetMg: 94000,
      toleranceMg: 500,
      uom: 'g',
    },
    {
      seq: 4,
      dyestuffCode: 'AUX-0101',
      name: 'Sodium Sulphate',
      colour: '#c9d2dc',
      targetMg: 24000000,
      toleranceMg: 120000,
      uom: 'kg',
    },
    {
      seq: 5,
      dyestuffCode: 'AUX-0107',
      name: 'Soda Ash',
      colour: '#e4eaf0',
      targetMg: 9600000,
      toleranceMg: 48000,
      uom: 'kg',
    },
  ],
};

/**
 * A live answer as the SERVER would send it (copy of the server's evaluation, D-05), so the
 * tests feed the UI realistic verdicts. Test-only: the UI itself never computes any of this.
 * `weightMg: null` = scale offline.
 */
export function serverLive(
  component: SessionComponent,
  weightMg: number | null,
  opts: {
    containerMissing?: boolean;
    capacityMg?: number;
    verification?: Verification['state'];
    requireScan?: boolean;
    overrideRequest?: LiveView['overrideRequest'];
  } = {},
): LiveView {
  const verification: Verification = {
    state: opts.verification ?? 'UNVERIFIED',
    scannedCode: opts.verification && opts.verification !== 'UNVERIFIED' ? 'SCANNED' : null,
    at: opts.verification && opts.verification !== 'UNVERIFIED' ? '2026-11-10T07:00:30.000Z' : null,
  };
  const identity: BlockedBy | null =
    verification.state === 'MISMATCH'
      ? 'IDENTITY_MISMATCH'
      : verification.state === 'UNVERIFIED' && opts.requireScan
        ? 'IDENTITY_NOT_VERIFIED'
        : null;
  const { targetMg, minMg, maxMg } = component;
  const barMaxMg = Math.floor((targetMg * 8 + 3) / 6);
  const capacityMg = opts.capacityMg ?? (component.scale.uom === 'kg' ? 32000000 : 3000000);
  const scale = {
    scaleId: component.scale.scaleId,
    label: component.scale.label,
    uom: component.scale.uom,
    capacityMg,
    online: weightMg !== null,
    errorCode: weightMg === null ? 'SCALE_OFFLINE' : null,
  };
  const base = { barMaxMg, targetMg, minMg, maxMg };
  if (weightMg === null) {
    return {
      sessionId: SESSION.sessionId,
      activeSeq: component.seq,
      verification,
      overrideRequest: opts.overrideRequest ?? null,
      scale,
      reading: null,
      evaluation: {
        ...base,
        zone: null,
        remainingMg: targetMg,
        fillMg: 0,
        surplusMg: 0,
        surplusPctTenths: 0,
        canConfirm: false,
        blockedBy: 'SCALE_OFFLINE',
        recoveryActions: [],
        overrideAvailable: false,
      },
    };
  }
  const zone: WeightZone =
    weightMg > maxMg
      ? 'OVER'
      : weightMg >= minMg
        ? 'OK'
        : weightMg * 10 >= targetMg * 9
          ? 'NEAR'
          : 'UNDER';
  const outOfRange = weightMg < 0 || weightMg > capacityMg;
  const blockedBy: BlockedBy | null = opts.containerMissing
    ? 'CONTAINER_MISSING'
    : identity
      ? identity
      : outOfRange
        ? 'OUT_OF_RANGE'
        : zone === 'OVER'
          ? 'OVER_TOLERANCE'
          : zone === 'OK'
            ? null
            : 'UNDER_TOLERANCE';
  const surplusMg = zone === 'OVER' ? weightMg - targetMg : 0;
  const overrideAvailable = blockedBy === 'OVER_TOLERANCE' || blockedBy === 'UNDER_TOLERANCE';
  return {
    sessionId: SESSION.sessionId,
    activeSeq: component.seq,
    verification,
    overrideRequest: opts.overrideRequest ?? null,
    scale,
    reading: { weightMg, stable: true, at: '2026-11-10T07:01:00.000Z' },
    evaluation: {
      ...base,
      zone,
      remainingMg: Math.max(targetMg - weightMg, 0),
      fillMg: Math.min(Math.max(weightMg, 0), barMaxMg),
      surplusMg,
      surplusPctTenths:
        surplusMg > 0 ? Math.floor((surplusMg * 1000 + Math.floor(targetMg / 2)) / targetMg) : 0,
      canConfirm: blockedBy === null,
      blockedBy,
      recoveryActions:
        zone === 'OVER'
          ? [
              'REMOVE_MATERIAL',
              'RETARE',
              'QUIT',
              ...(overrideAvailable ? (['SUPERVISOR_OVERRIDE'] as const) : []),
            ]
          : [],
      overrideAvailable,
    },
  };
}

/** A keyboard-wedge burst: every key in the same millisecond, then Enter. */
export function wedgeScan(code: string, target: EventTarget = window): void {
  for (const key of [...code, 'Enter']) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }
}

/** B-24187 complete (bolt 016): every component CONFIRMED, write-back as given. */
export function completeSession(writeBack: WriteBackView = WRITE_BACK_CONFIRMED): SessionView {
  return {
    ...tealSession(TEAL_COMPONENTS.length + 1),
    status: 'COMPLETE',
    completedAt: '2026-08-04T07:48:21.000Z',
    writeBack,
  };
}

export const WRITE_BACK_CONFIRMED: WriteBackView = {
  status: 'CONFIRMED',
  idempotencyKey: '7e014096-8495-487d-9656-c1b865c67b41',
  attempts: 1,
  lastAttemptAt: '2026-08-04T07:48:22.100Z',
  lastErrorCode: null,
  postingId: '11778778-7978-4698-86fb-af230f853d04',
  confirmedAt: '2026-08-04T07:48:22.000Z',
};

export const WRITE_BACK_PENDING: WriteBackView = {
  ...WRITE_BACK_CONFIRMED,
  status: 'PENDING',
  lastErrorCode: 'ORGATEX_UNAVAILABLE',
  postingId: null,
  confirmedAt: null,
};

/** The completion of B-24187 with the prototype's actuals (FR-16 AC2: 35.322 kg; 6 min 41 s). */
export const COMPLETION_CONFIRMED: CompletionView = {
  sessionId: SESSION.sessionId,
  batchId: 'B-24187',
  summary: {
    componentsWeighed: 5,
    componentCount: 5,
    allWithinTolerance: true,
    totalDispensedMg: 35_322_100,
    startedAt: '2026-08-04T07:41:40.000Z',
    completedAt: '2026-08-04T07:48:21.000Z',
    elapsedMs: 401_000,
    operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
  },
  writeBack: WRITE_BACK_CONFIRMED,
};

export const COMPLETION_PENDING: CompletionView = {
  ...COMPLETION_CONFIRMED,
  writeBack: WRITE_BACK_PENDING,
};

const RULE = '-'.repeat(32);

/** The composed B-24187 ticket as the server returns it (bolt 015). */
export const TICKET: TicketView = {
  sessionId: SESSION.sessionId,
  batchId: 'B-24187',
  header: 'FCI DYEING — WEIGHING TICKET',
  lines: [
    RULE,
    'BATCH   B-24187',
    'ORDER   SO-9931',
    'MACHINE JET-04',
    'SHADE   Teal 4C',
    'DATE    2026-08-04 07:48',
    'OPER.   R. Karim',
    RULE,
    'COMPONENT       TGT     ACT',
    'Blue RSPL    1240.0  1241.5 g',
    'Red RB        386.0   385.4 g',
    'Yellow RGB     94.0    94.2 g',
    'Na2SO4       24.000  23.980 kg',
    'Soda Ash      9.600   9.621 kg',
    RULE,
    'ALL WITHIN TOLERANCE',
  ],
  barcode: {
    symbology: 'CODE128',
    data: 'B-24187',
    svg: '<svg viewBox="0 0 10 4" xmlns="http://www.w3.org/2000/svg"><path d="M1 0L1 4"/></svg>',
  },
  printed: { count: 0, lastTicketId: null, lastPrintedAt: null },
};
