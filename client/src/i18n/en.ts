/**
 * English resource file (NFR-16): every operator-facing string of the station.
 * `{name}` placeholders are filled by `t()`.
 */
export const en = {
  'app.brand': 'WeighingMS',
  'app.crashed': 'The station screen stopped working. Reload the page to continue.',

  'topbar.batch': 'BATCH',
  'topbar.order': 'ORDER',
  'topbar.machine': 'MACHINE',
  'topbar.operator': 'Operator',

  'operator.title': 'Select operator',
  'operator.hint': 'Choose who is weighing on this station.',
  'operator.default': 'default',
  'operator.continue': 'Continue',
  'operator.loading': 'Loading operators…',
  'operator.loadFailed': 'Operators could not be loaded ({code}).',
  'operator.retry': 'Retry',

  'strip.scale3kg': 'SCALE 3 kg',
  'strip.scale32kg': 'SCALE 32 kg',
  'strip.scanner': 'SCANNER',
  'strip.printer': 'PRINTER',
  'strip.orgatex': 'ORGATEX',
  'strip.ready': 'READY',
  'strip.offline': 'OFFLINE',
  'strip.unknown': 'UNKNOWN',
  'strip.language': 'EN',
  'strip.unreachable': 'Station server not reachable',

  'queue.scanTitle': 'Scan a batch card to begin',
  'queue.scanHint': 'Or touch a row below.',
  'queue.receivedAt': 'Queue received from OrgaTEX at {time}.',
  'queue.col.batch': 'Batch',
  'queue.col.order': 'Order',
  'queue.col.machine': 'Machine',
  'queue.col.fabric': 'Fabric / lot',
  'queue.col.shade': 'Shade',
  'queue.col.components': 'Comp.',
  'queue.col.status': 'Status',
  'queue.loading': 'Loading the batch queue…',
  'queue.empty': 'No batches released for {stationId}',
  'queue.loadFailed': 'The batch queue could not be loaded ({code}).',
  'queue.retry': 'Retry',
  'queue.starting': 'Starting {batchId}…',

  'status.QUEUED': 'QUEUED',
  'status.RELEASED': 'RELEASED',
  'status.WEIGHING': 'WEIGHING',
  'status.WEIGHED': 'WEIGHED',
  'status.CANCELLED': 'CANCELLED',

  'error.BATCH_NOT_RELEASED': 'Batch not released',
  'error.BATCH_NOT_FOUND': 'Batch not found',
  'error.BATCH_ALREADY_WEIGHED': 'Batch already weighed',
  'error.ORGATEX_UNAVAILABLE': 'OrgaTEX unavailable',
  'error.NETWORK_UNREACHABLE': 'Station server not reachable',
  'error.startFailed': 'Could not start batch {batchId} ({code})',

  'weigh.loading': 'Loading the session…',
  'weigh.loadFailed': 'The session could not be loaded ({code}).',
  'weigh.recipe': 'Recipe · {shade}',
  'weigh.progress': '{done} of {total} components weighed',
  'weigh.meta': '{code} · LOT {lot} · CONTAINER {container} · TARE {tare}',
  'weigh.metaNoContainer': '{code} · LOT {lot} · NO CONTAINER',
  'weigh.scaleSelected': 'Scale selected',
  'weigh.automatic': 'automatic',
  'weigh.weighedNow': 'Weighed now',
  'weigh.stillToWeigh': 'Still to weigh',
  'weigh.target': 'Target',
  'weigh.scaleOffline': 'SCALE OFFLINE',
  'weigh.noLiveData': 'NO DATA',
  'weigh.progressLabel': 'Weighing progress',
  'weigh.tolerance': 'TOLERANCE ±{tolerance} {uom}  ({min} – {max})',
  'weigh.status.dispense': 'DISPENSE — {remaining} {uom} REMAINING',
  'weigh.status.ok': 'WITHIN TOLERANCE — PRESS OK TO CONFIRM',
  'weigh.status.over': 'OVER TOLERANCE — SURPLUS +{surplus} {uom}',
  'weigh.status.offline': 'SCALE OFFLINE',
  'weigh.status.outOfRange': 'READING OUT OF RANGE',
  'weigh.status.noContainer': 'NO CONTAINER ASSIGNED',
  'weigh.status.liveFailed': 'LIVE WEIGHT UNAVAILABLE ({code})',
  'weigh.state.CONFIRMED': '✓ CONFIRMED',
  'weigh.state.ACTIVE': 'WEIGHING',
  'weigh.state.PENDING': 'PENDING',
  'weigh.key.confirm': 'OK · Confirm',
  'weigh.key.retare': 'Re-tare',
  'weigh.key.quit': 'Quit',
  'weigh.key.override': 'Supervisor override',
  'weigh.key.f1': 'F1',
  'weigh.key.f2': 'F2',
  'weigh.key.f4': 'F4',

  'sim.title': 'TRAINING SIMULATION',
  'sim.subtitle': 'Drives the dummy devices for training. Not part of the station.',
  'sim.hide': 'Hide',
  'sim.show': 'Show training simulation',
  'sim.active': 'Active component: {name} on {scale} · target {target}',
  'sim.noActive': 'No active component: start a batch to use the scale controls.',
  'sim.dispense': 'Simulate dispense',
  'sim.overshoot': 'Simulate overshoot',
  'sim.setWeight': 'Set weight',
  'sim.remove': 'Remove',
  'sim.weightLabel': 'Weight ({uom})',
  'sim.removeLabel': 'Amount ({uom})',
  'sim.scan': 'Scan',
  'sim.scanLabel': 'Code',
  'sim.faults': 'Faults (device offline)',
  'sim.device.scale-3kg': 'Scale 3 kg',
  'sim.device.scale-32kg': 'Scale 32 kg',
  'sim.device.scanner': 'Scanner',
  'sim.device.printer': 'Printer',
  'sim.device.orgatex': 'OrgaTEX',
  'sim.faultsUnknown': 'Fault states could not be read ({code}).',
  'sim.reset': 'Reset scenario',
  'sim.back': 'Back to queue',
  'sim.done': '{action}: done',
  'sim.failed': '{action} failed ({code})',
  'sim.badNumber': 'Enter a weight in {uom} with at most {decimals} decimals.',
} as const;

export type StringKey = keyof typeof en;

export function t(key: StringKey, params: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

/** For keys built from server codes (`error.<CODE>`, `status.<STATUS>`): null when there is no string. */
export function tKnown(key: string, params: Record<string, string | number> = {}): string | null {
  return key in en ? t(key as StringKey, params) : null;
}
