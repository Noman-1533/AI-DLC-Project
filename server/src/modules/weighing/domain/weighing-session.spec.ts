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
  liveTransition,
  overrideComponent,
  withCleared,
  withOverrideRequest,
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
  result: null,
  overshootStartedAt: null,
  overrideRequest: null,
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
    result: null,
    overshootStartedAt: null,
    overrideRequest: null,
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
      supervisorId: null,
      overrideReason: null,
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

describe('overshoot episode, override request and override (bolt 012)', () => {
  const at = new Date('2026-12-22T10:00:00.000Z');
  const active = (over: Partial<SessionComponent> = {}): SessionComponent => ({
    ...component(3, 'ACTIVE'),
    containerId: 'C-12',
    tareMg: 214_000,
    ...over,
  });

  it('liveTransition: opens an episode on the first OVER, closes it when leaving OVER', () => {
    expect(liveTransition(active(), 'OVER')).toEqual({
      openEpisode: true,
      closeEpisode: false,
      dropRequest: false,
    });
    const open = active({ overshootStartedAt: at });
    expect(liveTransition(open, 'OVER').openEpisode).toBe(false); // once per episode
    expect(liveTransition(open, 'OK').closeEpisode).toBe(true);
    expect(liveTransition(open, 'NEAR').closeEpisode).toBe(true);
    expect(liveTransition(open, null)).toEqual({
      openEpisode: false,
      closeEpisode: false,
      dropRequest: false,
    }); // offline changes nothing
  });

  it('liveTransition: an override request is dropped only once the weight is back in the band', () => {
    const requested = active({ overrideRequest: { requestedAt: at, operatorId: 'OP-01' } });
    expect(liveTransition(requested, 'OK').dropRequest).toBe(true);
    expect(liveTransition(requested, 'OVER').dropRequest).toBe(false);
    expect(liveTransition(requested, 'UNDER').dropRequest).toBe(false);
    expect(liveTransition(active(), 'OK').dropRequest).toBe(false);
  });

  it('withCleared / withOverrideRequest touch only the component named', () => {
    const both = [
      active({ overshootStartedAt: at, overrideRequest: { requestedAt: at, operatorId: 'OP-01' } }),
      { ...component(4, 'PENDING'), overshootStartedAt: at },
    ];
    const cleared = withCleared(both, 3);
    expect(cleared[0]).toMatchObject({ overshootStartedAt: null, overrideRequest: null });
    expect(cleared[1].overshootStartedAt).toEqual(at);
    expect(withCleared(both, 3, { request: true })[0].overshootStartedAt).toEqual(at);
    expect(withCleared(both, 3, { episode: true })[0]).toMatchObject({
      overshootStartedAt: null,
      overrideRequest: { operatorId: 'OP-01' },
    });
    const request = { requestedAt: at, operatorId: 'OP-01' };
    expect(withOverrideRequest([active()], 3, request)[0].overrideRequest).toEqual(request);
    expect(withOverrideRequest(both, 3, null)[0].overrideRequest).toBeNull();
  });

  it('a quit closes the episode and drops the request', () => {
    const q = abandonComponent(
      [
        active({
          overshootStartedAt: at,
          overrideRequest: { requestedAt: at, operatorId: 'OP-01' },
        }),
      ],
      3,
      96_400,
      'OP-01',
    );
    expect(q.components[0]).toMatchObject({ overshootStartedAt: null, overrideRequest: null });
  });

  it('override: an OVERRIDDEN record with supervisor and reason, the OVERRIDE event, progression', () => {
    const o = overrideComponent(
      [active({ overshootStartedAt: at }), component(4, 'PENDING')],
      3,
      { weightMg: 96_400, stable: true },
      {
        recordId: 'R-9',
        sessionId: 'S-1',
        batchId: 'B-24187',
        operatorId: 'OP-01',
        confirmedAt: at,
      },
      { supervisorId: 'SUP-01', reason: 'Re-dye agreed with the dyer' },
      { surplusMg: 2_400 },
    );
    expect(o.record).toMatchObject({
      result: 'OVERRIDDEN',
      actualMg: 96_400,
      supervisorId: 'SUP-01',
      overrideReason: 'Re-dye agreed with the dyer',
    });
    expect(o.components[0]).toMatchObject({
      state: 'CONFIRMED',
      result: 'OVERRIDDEN',
      overshootStartedAt: null,
    });
    expect(o.next?.seq).toBe(4);
    expect(o.event.payload).toMatchObject({ result: 'OVERRIDDEN', nextActiveSeq: 4 });
    expect(o.overrideEvent).toEqual({
      type: 'OVERRIDE',
      operatorId: 'OP-01',
      payload: {
        seq: 3,
        recordId: 'R-9',
        supervisorId: 'SUP-01',
        reason: 'Re-dye agreed with the dyer',
        actualMg: 96_400,
        surplusMg: 2_400,
      },
    });
  });
});
