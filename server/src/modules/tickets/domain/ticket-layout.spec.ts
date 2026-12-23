import {
  formatDateTime,
  formatQuantity,
  NAME_WIDTH,
  reprintLine,
  shortName,
  TICKET_WIDTH,
  ticketLines,
  type TicketComponent,
  type TicketInput,
} from './ticket-layout';

const component = (
  seq: number,
  dyestuffCode: string,
  name: string,
  uom: string,
  targetMg: number,
  actualMg: number,
  overriddenBy: string | null = null,
): TicketComponent => ({
  seq,
  dyestuffCode,
  name,
  uom,
  targetMg,
  actualMg,
  result: overriddenBy ? 'OVERRIDDEN' : 'IN_TOLERANCE',
  supervisorId: overriddenBy,
});

/** B-24187 with the prototype's actuals (FR-16 AC2) and the seeded short names. */
const b24187 = (over: Partial<TicketInput> = {}): TicketInput => ({
  batchId: 'B-24187',
  orderNo: 'SO-9931',
  machine: 'JET-04',
  shade: 'Teal 4C',
  completedAt: new Date('2026-08-04T01:48:30Z'),
  operators: ['R. Karim', 'R. Karim'],
  timeZone: 'Asia/Dhaka', // UTC+6: 07:48 local, the prototype's time
  shortNames: new Map([
    ['DYE-1180', 'Blue RSPL'],
    ['DYE-2204', 'Red RB'],
    ['DYE-4471', 'Yellow RGB'],
    ['AUX-0101', 'Na2SO4'],
    ['AUX-0107', 'Soda Ash'],
  ]),
  components: [
    component(5, 'AUX-0107', 'Soda Ash', 'kg', 9_600_000, 9_621_000),
    component(1, 'DYE-1180', 'Remazol Brill. Blue RSPL', 'g', 1_240_000, 1_241_500),
    component(2, 'DYE-2204', 'Remazol Red RB', 'g', 386_000, 385_400),
    component(3, 'DYE-4471', 'Remazol Yellow RGB', 'g', 94_000, 94_200),
    component(4, 'AUX-0101', 'Sodium Sulphate', 'kg', 24_000_000, 23_980_000),
  ],
  ...over,
});

const RULE = '-'.repeat(32);

describe('ticketLines (story 005/001, FR-18; plan decisions 3-9)', () => {
  it('B-24187 gives the prototype ticket: fields, one line per component in seq order, the result', () => {
    expect(ticketLines(b24187())).toEqual([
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
      'Yellow RGB     94.0    94.2 g', // FR-18 AC2's example
      'Na2SO4       24.000  23.980 kg',
      'Soda Ash      9.600   9.621 kg',
      RULE,
      'ALL WITHIN TOLERANCE',
    ]);
  });

  it('OVERRIDDEN components replace the result with a notice naming each and its supervisor', () => {
    const input = b24187();
    input.components[0] = component(
      5,
      'AUX-0107',
      'Soda Ash',
      'kg',
      9_600_000,
      9_700_000,
      'SUP-01',
    );
    input.components[3] = component(
      3,
      'DYE-4471',
      'Remazol Yellow RGB',
      'g',
      94_000,
      99_000,
      'SUP-02',
    );
    expect(ticketLines(input).slice(-3)).toEqual([
      'TOLERANCE OVERRIDDEN:',
      ' Yellow RGB (SUP-02)',
      ' Soda Ash (SUP-01)',
    ]);
  });

  it('an overridden record without a supervisor id still prints its line', () => {
    const input = b24187({
      components: [{ ...component(1, 'X', 'X', 'g', 1, 1), result: 'OVERRIDDEN' }],
    });
    expect(ticketLines(input).at(-1)).toBe(' X (?)');
  });

  it('a reprint starts with "*** REPRINT <time> ***"; everything else is the original (story 003 AC2)', () => {
    const original = ticketLines(b24187());
    const reprint = ticketLines(b24187({ reprintedAt: new Date('2026-08-04T02:02:00Z') }));
    expect(reprint[0]).toBe('*** REPRINT 2026-08-04 08:02 ***');
    expect(reprint.slice(1)).toEqual(original);
    expect(reprintLine(new Date('2026-08-04T02:02:00Z'), 'Asia/Dhaka')).toHaveLength(TICKET_WIDTH);
  });

  it('several operators are listed once each; long values are cut to the ticket width', () => {
    const lines = ticketLines(
      b24187({ operators: ['R. Karim', 'S. Ahmed', 'R. Karim'], shade: 'A'.repeat(40) }),
    );
    expect(lines).toContain('OPER.   R. Karim, S. Ahmed');
    expect(lines).toContain(`SHADE   ${'A'.repeat(24)}`);
    expect(lines.every((l) => l.length <= TICKET_WIDTH)).toBe(true);
  });

  it('a long component name is cut to the name column, with no wrap (story 001 edge case)', () => {
    const lines = ticketLines(
      b24187({
        components: [component(1, 'AUX-0210', 'Sequestering Agent', 'g', 500_000, 501_000)],
        shortNames: new Map(),
      }),
    );
    expect(lines).toContain('Sequesterin   500.0   501.0 g');
  });
});

describe('shortName', () => {
  const none = new Map<string, string>();
  it('a configured short name wins', () => {
    expect(
      shortName(
        { dyestuffCode: 'AUX-0101', name: 'Sodium Sulphate' },
        new Map([['AUX-0101', 'Na2SO4']]),
      ),
    ).toBe('Na2SO4');
  });
  it('else the rule drops "Remazol" and "Brill."', () => {
    expect(shortName({ dyestuffCode: 'D', name: 'Remazol Yellow RGB' }, none)).toBe('Yellow RGB');
    expect(shortName({ dyestuffCode: 'D', name: 'Remazol Brill. Blue RSPL' }, none)).toBe(
      'Blue RSPL',
    );
    expect(shortName({ dyestuffCode: 'D', name: 'Remazol Navy RGB' }, none)).toBe('Navy RGB');
  });
  it('other names are kept, cut to the column', () => {
    expect(shortName({ dyestuffCode: 'D', name: ' Soda Ash ' }, none)).toBe('Soda Ash');
    expect(shortName({ dyestuffCode: 'D', name: 'Sodium Sulphate' }, none)).toBe('Sodium Sulp');
    expect(shortName({ dyestuffCode: 'D', name: 'Remazol' }, none)).toBe('Remazol');
    // The rule would leave nothing: the full name is kept (cut to the column).
    expect(shortName({ dyestuffCode: 'D', name: 'Remazol Brill.' }, none)).toBe('Remazol Bri');
    expect(shortName({ dyestuffCode: 'D', name: 'Sodium Sulphate' }, none)).toHaveLength(
      NAME_WIDTH,
    );
  });
});

describe('formatQuantity: integer mg in the component unit, rounded half up', () => {
  it.each([
    [1_241_500, 'g', '1241.5'],
    [94_000, 'g', '94.0'],
    [94_249, 'g', '94.2'],
    [94_250, 'g', '94.3'],
    [0, 'g', '0.0'],
    [23_980_000, 'kg', '23.980'],
    [9_600_000, 'kg', '9.600'],
    [9_621_499, 'kg', '9.621'],
    [9_621_500, 'kg', '9.622'],
    [999_500, 'kg', '1.000'],
    [1_500, 'ml', '1.5'],
  ])('%i mg as %s → %s', (mg, uom, text) => {
    expect(formatQuantity(mg, uom)).toBe(text);
  });
});

describe('formatDateTime', () => {
  it('"yyyy-mm-dd hh:mm", 24-hour, in the given zone', () => {
    expect(formatDateTime(new Date('2026-12-31T18:05:00Z'), 'Asia/Dhaka')).toBe('2027-01-01 00:05');
    expect(formatDateTime(new Date('2026-08-04T13:48:00Z'), 'UTC')).toBe('2026-08-04 13:48');
  });
  it('defaults to the local zone', () => {
    expect(formatDateTime(new Date())).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  });
});
