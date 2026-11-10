/**
 * Test fixtures shaped like the station API answers (training scenario values).
 * Test-only: the architecture test skips __fixtures__, and no production module imports it.
 */
import type { Operator, QueueItem, SessionView, StationQueue, StationStatus } from '../api/types';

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
    },
  ],
};

/** A keyboard-wedge burst: every key in the same millisecond, then Enter. */
export function wedgeScan(code: string, target: EventTarget = window): void {
  for (const key of [...code, 'Enter']) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }
}
