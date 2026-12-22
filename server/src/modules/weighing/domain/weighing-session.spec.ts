import {
  abandonComponent,
  activeComponent,
  confirmComponent,
  alignStates,
  decideStart,
  RecipeLine,
  resumeEvents,
  SessionComponent,
  startComponents,
  UNVERIFIED,
  withVerification,
} from './weighing-session';

const line = (seq: number, targetMg = 1_000): RecipeLine => ({
  seq,
  dyestuffCode: `D-${seq}`,
  name: `Line ${seq}`,
  uom: 'g',
  lotNo: `L-${seq}`,
  containerId: `C-${seq}`,
  tareMg: 214_000,
  targetMg,
  toleranceMg: 10,
  colour: null,
});

const component = (seq: number, state: SessionComponent['state']): SessionComponent => ({
  ...line(seq),
  scaleId: 'scale-3kg',
  state,
  verification: UNVERIFIED,
  actualMg: null,
  confirmedAt: null,
});

describe('WeighingSession aggregate (story 001)', () => {
  it('decides create / resume / refuse from the batch’s latest session', () => {
    expect(decideStart(null)).toBe('create');
    expect(decideStart({ status: 'ACTIVE' })).toBe('resume');
    expect(decideStart({ status: 'COMPLETE' })).toBe('refuse');
  });

  it('a new session: recipe order, seq 1 ACTIVE, the rest PENDING, a scale per line', () => {
    const components = startComponents([line(3, 5_000_000), line(1), line(2)], (l) =>
      l.targetMg > 2_000_000 ? 'scale-32kg' : 'scale-3kg',
    );
    expect(components.map((c) => [c.seq, c.state, c.scaleId])).toEqual([
      [1, 'ACTIVE', 'scale-3kg'],
      [2, 'PENDING', 'scale-3kg'],
      [3, 'PENDING', 'scale-32kg'],
    ]);
    expect(components[0]).toMatchObject({ lotNo: 'L-1', containerId: 'C-1', tareMg: 214_000 });
  });

  it('refuses a recipe with no lines', () => {
    expect(() => startComponents([], () => 'scale-3kg')).toThrow('at least one recipe line');
  });

  it('the active component is the lowest seq not confirmed; none when all are confirmed', () => {
    expect(
      activeComponent([component(2, 'PENDING'), component(1, 'CONFIRMED'), component(3, 'PENDING')])
        ?.seq,
    ).toBe(2);
    expect(activeComponent([component(1, 'CONFIRMED')])).toBeNull();
  });

  it('resume after 2 confirmed lines: seq 3 ACTIVE, seq 1-2 kept, later lines PENDING (AC3)', () => {
    const aligned = alignStates([
      component(1, 'CONFIRMED'),
      component(2, 'CONFIRMED'),
      component(3, 'PENDING'),
      component(4, 'ACTIVE'), // stale state from before a crash
      component(5, 'PENDING'),
    ]);
    expect(aligned.map((c) => c.state)).toEqual([
      'CONFIRMED',
      'CONFIRMED',
      'ACTIVE',
      'PENDING',
      'PENDING',
    ]);
  });

  it('refuses a confirmation after an unconfirmed line (strict sequence, D-03)', () => {
    expect(() => alignStates([component(1, 'PENDING'), component(2, 'CONFIRMED')])).toThrow(
      'Component 2 is confirmed after an unconfirmed one',
    );
  });

  it('a resume by the same operator records SESSION_RESUMED only', () => {
    const components = [component(1, 'CONFIRMED'), component(2, 'ACTIVE')];
    expect(resumeEvents('OP-01', 'OP-01', components)).toEqual([
      {
        type: 'SESSION_RESUMED',
        operatorId: 'OP-01',
        payload: { activeSeq: 2, confirmedSeqs: [1] },
      },
    ]);
  });

  it('a different operator resuming adds OPERATOR_CHANGE first (edge case)', () => {
    const events = resumeEvents('OP-01', 'OP-02', [component(1, 'CONFIRMED')]);
    expect(events).toEqual([
      {
        type: 'OPERATOR_CHANGE',
        operatorId: 'OP-02',
        payload: { fromOperatorId: 'OP-01', toOperatorId: 'OP-02' },
      },
      {
        type: 'SESSION_RESUMED',
        operatorId: 'OP-02',
        payload: { activeSeq: null, confirmedSeqs: [1] },
      },
    ]);
  });
});

describe('WeighingSession commands (bolt 010: stories 005-007)', () => {
  const YELLOW: SessionComponent = {
    seq: 3,
    dyestuffCode: 'DYE-4471',
    name: 'Remazol Yellow RGB',
    uom: 'g',
    lotNo: '2026-0387',
    containerId: 'C-12',
    tareMg: 214_000,
    targetMg: 94_000,
    toleranceMg: 500,
    colour: '#d9a520',
    scaleId: 'scale-3kg',
    state: 'ACTIVE',
    verification: UNVERIFIED,
    actualMg: null,
    confirmedAt: null,
  };
  const at = new Date('2026-11-11T10:00:00.000Z');
  const context = {
    recordId: 'R-1',
    sessionId: 'S-1',
    batchId: 'B-24187',
    operatorId: 'OP-01',
    confirmedAt: at,
  };
  const teal = () => [
    component(1, 'CONFIRMED'),
    component(2, 'CONFIRMED'),
    YELLOW,
    component(4, 'PENDING'),
    component(5, 'PENDING'),
  ];

  it('confirm Yellow RGB at 94.2 g: the record snapshot (Workbook Step 25)', () => {
    const { record } = confirmComponent(teal(), 3, { weightMg: 94_200, stable: true }, context);
    expect(record).toEqual({
      recordId: 'R-1',
      sessionId: 'S-1',
      batchId: 'B-24187',
      seq: 3,
      dyestuffCode: 'DYE-4471',
      name: 'Remazol Yellow RGB',
      lotNo: '2026-0387',
      containerId: 'C-12',
      tareMg: 214_000,
      scaleId: 'scale-3kg',
      actualMg: 94_200,
      targetMg: 94_000,
      tolMinMg: 93_500,
      tolMaxMg: 94_500,
      result: 'IN_TOLERANCE',
      stable: true,
      operatorId: 'OP-01',
      confirmedAt: at,
    });
  });

  it('confirm moves the sequence on: 3 CONFIRMED with its actual, 4 ACTIVE, event payload', () => {
    const c = confirmComponent(teal(), 3, { weightMg: 94_200, stable: false }, context);
    expect(c.components.map((x) => [x.seq, x.state])).toEqual([
      [1, 'CONFIRMED'],
      [2, 'CONFIRMED'],
      [3, 'CONFIRMED'],
      [4, 'ACTIVE'],
      [5, 'PENDING'],
    ]);
    expect(c.components[2]).toMatchObject({ actualMg: 94_200, confirmedAt: at });
    expect(c.next?.seq).toBe(4);
    expect(c.record.stable).toBe(false); // stored, never gates (T-05)
    expect(c.event).toEqual({
      type: 'COMPONENT_CONFIRMED',
      operatorId: 'OP-01',
      payload: {
        seq: 3,
        recordId: 'R-1',
        actualMg: 94_200,
        result: 'IN_TOLERANCE',
        nextActiveSeq: 4,
      },
    });
  });

  it('the last confirm leaves no ACTIVE component: next and nextActiveSeq are null (decision 6)', () => {
    const last = [component(1, 'CONFIRMED'), { ...YELLOW, seq: 2 }];
    const c = confirmComponent(last, 2, { weightMg: 94_000, stable: true }, context);
    expect(c.components.every((x) => x.state === 'CONFIRMED')).toBe(true);
    expect(c.next).toBeNull();
    expect(c.event.payload).toMatchObject({ nextActiveSeq: null });
  });

  it('confirm is refused for a component that is not ACTIVE, or has no container', () => {
    expect(() => confirmComponent(teal(), 4, { weightMg: 1, stable: true }, context)).toThrow(
      'Component 4 is not the active one',
    );
    expect(() => confirmComponent(teal(), 9, { weightMg: 1, stable: true }, context)).toThrow(
      'Component 9 is not the active one',
    );
    const noContainer = [{ ...YELLOW, containerId: null, tareMg: null }];
    expect(() =>
      confirmComponent(noContainer, 3, { weightMg: 94_000, stable: true }, context),
    ).toThrow('Component 3 has no container');
  });

  it('verification is set on one component only; the last scan wins', () => {
    const verified = { state: 'VERIFIED' as const, scannedCode: 'DYE-4471', at };
    const once = withVerification(teal(), 3, verified);
    expect(once[2].verification).toEqual(verified);
    expect(once[3].verification).toEqual(UNVERIFIED);
    const mismatch = { state: 'MISMATCH' as const, scannedCode: 'DYE-1180', at };
    expect(withVerification(once, 3, mismatch)[2].verification).toEqual(mismatch);
  });

  it('quit keeps the component ACTIVE, resets its verification and logs ABANDON (decision 4)', () => {
    const scanned = withVerification(teal(), 3, { state: 'MISMATCH', scannedCode: 'X', at });
    const q = abandonComponent(scanned, 3, 60_000, 'OP-01');
    expect(q.components[2]).toMatchObject({ state: 'ACTIVE', verification: UNVERIFIED });
    expect(q.event).toEqual({
      type: 'ABANDON',
      operatorId: 'OP-01',
      payload: { seq: 3, discardedMg: 60_000 },
    });
    expect(abandonComponent(scanned, 3, null, 'OP-01').event.payload).toEqual({
      seq: 3,
      discardedMg: null,
    });
  });

  it('a new session starts every component UNVERIFIED, with no actual weight', () => {
    const [first] = startComponents([line(1)], () => 'scale-3kg');
    expect(first).toMatchObject({ verification: UNVERIFIED, actualMg: null, confirmedAt: null });
  });
});
