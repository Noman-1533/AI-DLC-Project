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

  'weigh.title': 'Weighing {batchId} · {shade}',
  'weigh.resumed': 'Session resumed',
  'weigh.started': 'Session started',
  'weigh.active': 'Active component: {seq} · {name} on {scale}',
  'weigh.placeholder': 'The Weigh screen arrives in bolt 009.',
  'weigh.back': 'Back to queue',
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
