import {
  assertValidScenario,
  readScenario,
  TrainingScenario,
} from '../src/shared/training-scenario/training-scenario';

describe('training-scenario.json (DB-2 single source)', () => {
  const scenario = readScenario();

  it('is valid: unique ids, seq 1..n, integer milligrams', () => {
    expect(() => assertValidScenario(scenario)).not.toThrow();
  });

  it('holds the approved B-24187 recipe (requirements scenario table, D-11)', () => {
    const b = scenario.orgatex.batches.find((x) => x.batchId === 'B-24187');
    expect(
      b?.recipe.map((c) => [c.dyestuffCode, c.targetMg, c.toleranceMg, c.uom, c.lotNo]),
    ).toEqual([
      ['DYE-1180', 1240000, 6000, 'g', '2026-0341'],
      ['DYE-2204', 386000, 2000, 'g', '2026-0298'],
      ['DYE-4471', 94000, 500, 'g', '2026-0387'],
      ['AUX-0101', 24000000, 120000, 'kg', '2026-0112'],
      ['AUX-0107', 9600000, 48000, 'kg', '2026-0155'],
    ]);
  });

  it('follows D-04: B-24187 and B-24188 RELEASED, B-24190 and B-24191 QUEUED', () => {
    expect(scenario.orgatex.batches.map((b) => [b.batchId, b.status])).toEqual([
      ['B-24187', 'RELEASED'],
      ['B-24188', 'RELEASED'],
      ['B-24190', 'QUEUED'],
      ['B-24191', 'QUEUED'],
    ]);
  });

  it('defines the two dummy scales (bolt 003 plan decisions 1-2)', () => {
    expect(scenario.devices.scales).toEqual([
      { scaleId: 'scale-3kg', class: 'precision', capacityMg: 3000000, resolutionMg: 100 },
      { scaleId: 'scale-32kg', class: 'floor', capacityMg: 32000000, resolutionMg: 1000 },
    ]);
  });

  describe('assertValidScenario rejects', () => {
    const base = (): TrainingScenario => structuredClone(scenario);

    it('a fractional quantity', () => {
      const s = base();
      s.orgatex.batches[0].recipe[2].targetMg = 94000.5;
      expect(() => assertValidScenario(s)).toThrow(/integer/);
    });

    it('a duplicate batch id', () => {
      const s = base();
      s.orgatex.batches[1].batchId = 'B-24187';
      expect(() => assertValidScenario(s)).toThrow(/Duplicate/);
    });

    it('an out-of-order recipe sequence', () => {
      const s = base();
      s.orgatex.batches[0].recipe[0].seq = 2;
      expect(() => assertValidScenario(s)).toThrow(/seq/);
    });

    it('a duplicate scale id', () => {
      const s = base();
      s.devices.scales[1].scaleId = 'scale-3kg';
      expect(() => assertValidScenario(s)).toThrow(/Duplicate scaleId/);
    });

    it('an unknown scale class', () => {
      const s = base();
      (s.devices.scales[0] as { class: string }).class = 'bench';
      expect(() => assertValidScenario(s)).toThrow(/class must be one of/);
    });

    it('a fractional or zero scale resolution', () => {
      const s = base();
      s.devices.scales[0].resolutionMg = 0.5;
      expect(() => assertValidScenario(s)).toThrow(/integer/);
      s.devices.scales[0].resolutionMg = 0;
      expect(() => assertValidScenario(s)).toThrow(/positive/);
    });

    it('a duplicate container id', () => {
      const s = base();
      s.weighingms.containers[1].containerId = 'C-09';
      expect(() => assertValidScenario(s)).toThrow(/Duplicate containerId/);
    });

    it('a fractional container tare', () => {
      const s = base();
      s.weighingms.containers[0].tareMg = 214000.5;
      expect(() => assertValidScenario(s)).toThrow(/C-09.tareMg must be a non-negative integer/);
    });

    it('an unknown container scale class', () => {
      const s = base();
      (s.weighingms.containers[0] as { scaleClass: string }).scaleClass = 'bench';
      expect(() => assertValidScenario(s)).toThrow(/scaleClass must be one of/);
    });

    it('a component assigned twice', () => {
      const s = base();
      s.weighingms.containerAssignments.push({ batchId: 'B-24187', seq: 1, containerId: 'C-11' });
      expect(() => assertValidScenario(s)).toThrow(/Duplicate container assignment B-24187#1/);
    });

    it('an assignment to an unknown container', () => {
      const s = base();
      s.weighingms.containerAssignments[0].containerId = 'Z-99';
      expect(() => assertValidScenario(s)).toThrow(/unknown container Z-99/);
    });

    it('a duplicate operator id', () => {
      const s = base();
      s.weighingms.operators.push({ ...s.weighingms.operators[0], isDefault: false });
      expect(() => assertValidScenario(s)).toThrow(/Duplicate operatorId OP-01/);
    });

    it('an operator without a name or shift', () => {
      const s = base();
      s.weighingms.operators[0].shift = ' ';
      expect(() => assertValidScenario(s)).toThrow(/OP-01: name and shift are required/);
    });

    it('no default operator, or two', () => {
      const none = base();
      none.weighingms.operators[0].isDefault = false;
      expect(() => assertValidScenario(none)).toThrow(/Exactly one operator must be the default/);
      const two = base();
      two.weighingms.operators.push({
        operatorId: 'OP-02',
        name: 'X',
        shift: 'Y',
        isDefault: true,
      });
      expect(() => assertValidScenario(two)).toThrow(/Exactly one operator must be the default/);
    });

    it('a duplicate ticket short name, or one that does not fit the ticket column (bolt 015)', () => {
      const twice = base();
      twice.weighingms.ticketShortNames!.push({ dyestuffCode: 'DYE-1180', shortName: 'X' });
      expect(() => assertValidScenario(twice)).toThrow(/Duplicate short name DYE-1180/);
      for (const shortName of ['Twelve chars', '', ' Pad', 'Bleué']) {
        const s = base();
        s.weighingms.ticketShortNames![0].shortName = shortName;
        expect(() => assertValidScenario(s)).toThrow(/shortName must be 1-11 printable ASCII/);
      }
    });
  });

  it('seeds only the operator the requirements name: R. Karim · Shift A, the default (D-12)', () => {
    expect(scenario.weighingms.operators).toEqual([
      { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A', isDefault: true },
    ]);
  });

  it('assigns the B-24187 containers of the scenario table, and the same to B-24188 (plan decision 4)', () => {
    const forBatch = (id: string) =>
      scenario.weighingms.containerAssignments
        .filter((a) => a.batchId === id)
        .map((a) => [a.seq, a.containerId]);
    const expected = [
      [1, 'C-09'],
      [2, 'C-11'],
      [3, 'C-12'],
      [4, 'D-03'],
      [5, 'D-05'],
    ];
    expect(forBatch('B-24187')).toEqual(expected);
    expect(forBatch('B-24188')).toEqual(expected);
    expect(forBatch('B-24190')).toEqual([]);
    expect(forBatch('B-24191')).toEqual([]);
  });

  it('seeds the short names of the prototype ticket for B-24187 (bolt 015, plan decision 3)', () => {
    expect(scenario.weighingms.ticketShortNames).toEqual([
      { dyestuffCode: 'DYE-1180', shortName: 'Blue RSPL' },
      { dyestuffCode: 'DYE-2204', shortName: 'Red RB' },
      { dyestuffCode: 'DYE-4471', shortName: 'Yellow RGB' },
      { dyestuffCode: 'AUX-0101', shortName: 'Na2SO4' },
      { dyestuffCode: 'AUX-0107', shortName: 'Soda Ash' },
    ]);
  });

  it('accepts a scenario without the weighingms section (older files)', () => {
    const s = structuredClone(scenario) as Partial<TrainingScenario>;
    delete s.weighingms;
    expect(() => assertValidScenario(s as TrainingScenario)).not.toThrow();
  });
});
