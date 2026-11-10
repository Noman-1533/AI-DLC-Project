import {
  activeComponent,
  alignStates,
  decideStart,
  RecipeLine,
  resumeEvents,
  SessionComponent,
  startComponents,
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
});

const component = (seq: number, state: SessionComponent['state']): SessionComponent => ({
  ...line(seq),
  scaleId: 'scale-3kg',
  state,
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
