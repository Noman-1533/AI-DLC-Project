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
  });
});
