/**
 * The weighing ticket's text (story 005/001, FR-18; plan decisions 3-9): a pure function of the
 * completed session's snapshot, its records, the short names and the configured header. Nothing
 * here comes from the client (story 001 AC3).
 */

/** Columns of the ticket (a common 58 mm thermal printer, plan decision 4). */
export const TICKET_WIDTH = 32;
/** The component-name column. */
export const NAME_WIDTH = 11;

export interface TicketComponent {
  seq: number;
  dyestuffCode: string;
  name: string;
  /** The component's unit; 'kg' → 3 decimals, anything else is shown in g with 1 decimal. */
  uom: string;
  targetMg: number;
  actualMg: number;
  result: 'IN_TOLERANCE' | 'OVERRIDDEN';
  supervisorId: string | null;
}

export interface TicketInput {
  batchId: string;
  orderNo: string;
  machine: string;
  shade: string;
  /** The batch's completion time: the ticket's DATE (plan decision 6). */
  completedAt: Date;
  /** Operator names of the records, in seq order. */
  operators: string[];
  components: TicketComponent[];
  shortNames: ReadonlyMap<string, string>;
  /** Set for a reprint (story 003): the print time of this ticket. */
  reprintedAt?: Date | null;
  /** IANA time zone; default: the station's (the server's) local zone. */
  timeZone?: string;
}

const RULE = '-'.repeat(TICKET_WIDTH);

export function ticketLines(input: TicketInput): string[] {
  const components = [...input.components].sort((a, b) => a.seq - b.seq);
  const overridden = components.filter((c) => c.result === 'OVERRIDDEN');
  const lines: string[] = [];
  if (input.reprintedAt) lines.push(reprintLine(input.reprintedAt, input.timeZone));
  lines.push(
    RULE,
    field('BATCH', input.batchId),
    field('ORDER', input.orderNo),
    field('MACHINE', input.machine),
    field('SHADE', input.shade),
    field('DATE', formatDateTime(input.completedAt, input.timeZone)),
    field('OPER.', [...new Set(input.operators)].join(', ')),
    RULE,
    columns('COMPONENT', 'TGT', 'ACT', ''),
    ...components.map((c) =>
      columns(
        shortName(c, input.shortNames),
        formatQuantity(c.targetMg, c.uom),
        formatQuantity(c.actualMg, c.uom),
        unitLabel(c.uom),
      ),
    ),
    RULE,
  );
  if (overridden.length === 0) {
    lines.push('ALL WITHIN TOLERANCE');
  } else {
    lines.push('TOLERANCE OVERRIDDEN:');
    for (const c of overridden) {
      lines.push(
        cut(` ${shortName(c, input.shortNames)} (${c.supervisorId ?? '?'})`, TICKET_WIDTH),
      );
    }
  }
  return lines;
}

/** `*** REPRINT yyyy-mm-dd hh:mm ***` (story 003 AC1): exactly the ticket width. */
export function reprintLine(at: Date, timeZone?: string): string {
  return `*** REPRINT ${formatDateTime(at, timeZone)} ***`;
}

/**
 * The configured short name, else the naming rule: drop the brand prefix "Remazol" and the
 * abbreviation "Brill." ("Remazol Yellow RGB" → "Yellow RGB"); cut to the name column.
 */
export function shortName(
  c: Pick<TicketComponent, 'dyestuffCode' | 'name'>,
  shortNames: ReadonlyMap<string, string>,
): string {
  const configured = shortNames.get(c.dyestuffCode);
  const derived = c.name
    .trim()
    .replace(/^Remazol\s+/i, '')
    .replace(/^Brill\.\s*/i, '')
    .trim();
  return cut(configured ?? (derived || c.name.trim()), NAME_WIDTH);
}

/** Integer mg → "1241.5" (g, 1 decimal) or "23.980" (kg, 3 decimals), rounded half up. */
export function formatQuantity(mg: number, uom: string): string {
  if (uom === 'kg') {
    const grams = Math.floor((mg + 500) / 1000);
    return `${Math.floor(grams / 1000)}.${String(grams % 1000).padStart(3, '0')}`;
  }
  const tenths = Math.floor((mg + 50) / 100);
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

/** "yyyy-mm-dd hh:mm" (FR-18) in the given zone (default: local). */
export function formatDateTime(at: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const p = (type: Intl.DateTimeFormatPartTypes) => parts.find((x) => x.type === type)?.value;
  return `${p('year')}-${p('month')}-${p('day')} ${p('hour')}:${p('minute')}`;
}

function unitLabel(uom: string): string {
  return uom === 'kg' ? 'kg' : 'g';
}

function field(label: string, value: string): string {
  return cut(`${label.padEnd(8)}${value}`, TICKET_WIDTH);
}

function columns(name: string, target: string, actual: string, unit: string): string {
  const row = `${name.padEnd(NAME_WIDTH)} ${target.padStart(7)} ${actual.padStart(7)}`;
  return (unit ? `${row} ${unit}` : row).trimEnd();
}

function cut(text: string, width: number): string {
  return text.length > width ? text.slice(0, width).trimEnd() : text;
}
