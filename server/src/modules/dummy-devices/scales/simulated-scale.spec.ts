import { SimulatedScale, TICK_MS } from './simulated-scale';

const precision = {
  scaleId: 'scale-3kg',
  class: 'precision' as const,
  capacityMg: 3000000,
  resolutionMg: 100,
};
const floor = {
  scaleId: 'scale-32kg',
  class: 'floor' as const,
  capacityMg: 32000000,
  resolutionMg: 1000,
};

/** Reads the scale once per tick until it is stable (or a safety limit), returning every value. */
function runUntilStable(scale: SimulatedScale, start: number, maxTicks = 2000) {
  const values: number[] = [];
  let t = start;
  for (let i = 0; i < maxTicks; i++) {
    t += TICK_MS;
    const reading = scale.read(t);
    values.push(reading.weightMg);
    if (reading.isStable) return { values, ticks: i + 1, end: t };
  }
  throw new Error('scale never settled');
}

describe('SimulatedScale (DB-4 weight model, fake clock)', () => {
  it('starts at 0 mg, stable, not over capacity', () => {
    expect(new SimulatedScale(precision).read(0)).toEqual({
      weightMg: 0,
      isStable: true,
      isOverCapacity: false,
    });
  });

  describe('dispense (story 002 AC1)', () => {
    it('rises monotonically, fast then easing, and settles exactly at 94 200 mg, stable', () => {
      const scale = new SimulatedScale(precision);
      expect(scale.moveTo(94200, 0)).toMatchObject({ weightMg: 0, isStable: false });

      const { values, ticks } = runUntilStable(scale, 0);

      expect(values.at(-1)).toBe(94200);
      for (let i = 1; i < values.length; i++)
        expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
      expect(Math.max(...values)).toBe(94200); // no overshoot unless requested
      const steps = values.map((v, i) => v - (i === 0 ? 0 : values[i - 1]));
      expect(steps[0]).toBeGreaterThan(5 * steps[steps.length - 2]); // big first, small last
      expect(ticks).toBeLessThan(150); // about 2-4 s of 34 ms ticks
    });

    it('is not stable while moving and stable once settled (story 002 AC5)', () => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(94200, 0);
      expect(scale.read(TICK_MS).isStable).toBe(false);
      const { end } = runUntilStable(scale, TICK_MS);
      expect(scale.read(end + 10000)).toEqual({
        weightMg: 94200,
        isStable: true,
        isOverCapacity: false,
      });
    });

    it('is deterministic: one late read equals reading every tick', () => {
      const a = new SimulatedScale(precision);
      const b = new SimulatedScale(precision);
      a.moveTo(94200, 0);
      b.moveTo(94200, 0);
      for (let t = TICK_MS; t <= 20 * TICK_MS; t += TICK_MS) a.read(t);
      expect(b.read(20 * TICK_MS)).toEqual(a.read(20 * TICK_MS));
      expect(a.read(20 * TICK_MS + TICK_MS - 1)).toEqual(a.read(20 * TICK_MS)); // no step before 34 ms
    });

    it('retargets from the current weight when a new dispense arrives mid-ramp (edge case)', () => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(94200, 0);
      const mid = scale.read(10 * TICK_MS).weightMg;
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(94200);

      scale.moveTo(50000, 10 * TICK_MS);
      expect(scale.read(10 * TICK_MS).weightMg).toBe(mid); // no jump
      const { values } = runUntilStable(scale, 10 * TICK_MS);
      expect(values.at(-1)).toBe(50000);
    });

    it('settles immediately when asked to move to where it already is', () => {
      const scale = new SimulatedScale(precision);
      scale.setWeight(94000, 0);
      expect(scale.moveTo(94000, 0)).toMatchObject({ weightMg: 94000, isStable: true });
    });
  });

  describe('overshoot and remove (story 002 AC2, AC4)', () => {
    it('settles at target + 4.8 × tol when moved there (96.4 g for Yellow RGB)', () => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(94000 + 4.8 * 500, 0);
      expect(runUntilStable(scale, 0).values.at(-1)).toBe(96400);
    });

    it('eases down from 96.4 g to 94.4 g, monotonically, when 2 g is removed', () => {
      const scale = new SimulatedScale(precision);
      scale.setWeight(96400, 0);
      expect(scale.remove(2000, 0)).toMatchObject({ weightMg: 96400, isStable: false });
      const { values } = runUntilStable(scale, 0);
      for (let i = 1; i < values.length; i++) expect(values[i]).toBeLessThanOrEqual(values[i - 1]);
      expect(values.at(-1)).toBe(94400);
      expect(values.length).toBeGreaterThan(2); // eased, not a jump
    });

    it('eases all the way to 0 when everything is removed', () => {
      const scale = new SimulatedScale(precision);
      scale.setWeight(94000, 0);
      scale.remove(94000, 0);
      expect(runUntilStable(scale, 0).values.at(-1)).toBe(0);
    });
  });

  describe('set-weight (story 002 AC3)', () => {
    it.each([93400, 93500, 94000, 94500, 94600])('reads back %i mg exactly and stable', (mg) => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(1000000, 0); // even in the middle of a ramp
      scale.read(5 * TICK_MS);
      expect(scale.setWeight(mg, 5 * TICK_MS)).toEqual({
        weightMg: mg,
        isStable: true,
        isOverCapacity: false,
      });
      expect(scale.read(60000).weightMg).toBe(mg);
    });
  });

  describe('tare (story 001 AC3) and net weight', () => {
    it('makes the current gross the tare: next net reading is 0, later readings are net', () => {
      const scale = new SimulatedScale(precision);
      scale.setWeight(214000, 0); // container C-12
      expect(scale.tare(0).weightMg).toBe(0);
      scale.moveTo(94200, 0);
      expect(runUntilStable(scale, 0).values.at(-1)).toBe(94200);
    });

    it('reports a negative net weight as it is when the container is lifted (U-09)', () => {
      const scale = new SimulatedScale(precision);
      scale.setWeight(214000, 0);
      scale.tare(0);
      scale.remove(214000, 0);
      expect(runUntilStable(scale, 0).values.at(-1)).toBe(-214000);
    });

    it('never goes below 0 g gross', () => {
      const scale = new SimulatedScale(precision);
      scale.remove(5000, 0);
      expect(scale.read(0)).toMatchObject({ weightMg: 0, isStable: true });
    });
  });

  describe('capacity and resolution', () => {
    it('holds a landing above capacity at capacity and flags it (edge case)', () => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(3500000, 0);
      const { values } = runUntilStable(scale, 0);
      expect(values.at(-1)).toBe(3000000);
      expect(scale.read(100000).isOverCapacity).toBe(true);
      expect(scale.setWeight(1000, 100000).isOverCapacity).toBe(false);
    });

    it('flags over capacity only once the load reaches capacity, not while still rising (Test stage defect)', () => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(3500000, 0);
      const first = scale.read(TICK_MS);
      expect(first.weightMg).toBeLessThan(3000000);
      expect(first.isOverCapacity).toBe(false);
      expect(scale.read(100000)).toMatchObject({ weightMg: 3000000, isOverCapacity: true });
    });

    it('clears the flag when material is removed from an overloaded scale', () => {
      const scale = new SimulatedScale(precision);
      scale.setWeight(3500000, 0);
      expect(scale.read(0).isOverCapacity).toBe(true);
      scale.remove(1000000, 0);
      expect(scale.read(TICK_MS).isOverCapacity).toBe(false);
      expect(scale.read(100000)).toMatchObject({ weightMg: 2000000, isOverCapacity: false });
    });

    it('rounds an exact weight to the resolution on the 32 kg floor scale', () => {
      const f = new SimulatedScale(floor);
      expect(f.setWeight(93400, 0).weightMg).toBe(93000);
      expect(f.setWeight(93500, 0).weightMg).toBe(94000);
    });

    it('rounds readings to the resolution: 0.1 g on the 3 kg scale, 1 g on the 32 kg scale', () => {
      const p = new SimulatedScale(precision);
      p.moveTo(94200, 0);
      const f = new SimulatedScale(floor);
      f.moveTo(24000000, 0);
      for (let t = TICK_MS; t < 100 * TICK_MS; t += TICK_MS) {
        expect(p.read(t).weightMg % 100).toBe(0);
        expect(f.read(t).weightMg % 1000).toBe(0);
      }
      expect(f.read(1000000).weightMg).toBe(24000000);
    });
  });

  describe('time edge cases', () => {
    it('allows tare while the weight is moving: net restarts from 0 and keeps rising (plan decision 6)', () => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(94200, 0);
      const mid = scale.read(10 * TICK_MS).weightMg;
      expect(mid).toBeGreaterThan(0);
      expect(scale.tare(10 * TICK_MS)).toMatchObject({ weightMg: 0, isStable: false });
      const { values } = runUntilStable(scale, 10 * TICK_MS);
      expect(values.at(-1)).toBe(94200 - mid);
    });

    it('settles in bounded work after a long gap between reads (a 1-hour idle station)', () => {
      const scale = new SimulatedScale(floor);
      scale.moveTo(0, 0);
      scale.setWeight(32000000, 0);
      scale.moveTo(0, 0); // worst case: full capacity to 0, minimum step 0
      const start = performance.now();
      expect(scale.read(3600000)).toMatchObject({ weightMg: 0, isStable: true });
      expect(performance.now() - start).toBeLessThan(20);
    });

    it('ignores a clock that steps backwards', () => {
      const scale = new SimulatedScale(precision);
      scale.moveTo(94200, 1000);
      expect(scale.read(500)).toMatchObject({ weightMg: 0, isStable: false });
      expect(runUntilStable(scale, 1000).values.at(-1)).toBe(94200);
    });
  });

  it('keeps two scales independent (story 001 AC4)', () => {
    const a = new SimulatedScale(precision);
    const b = new SimulatedScale(floor);
    a.setWeight(94000, 0);
    b.moveTo(24000000, 0);
    expect(a.read(5000)).toMatchObject({ weightMg: 94000, isStable: true });
    expect(b.read(5000).weightMg).toBe(24000000);
    b.tare(5000);
    expect(a.read(5000).weightMg).toBe(94000);
  });
});
