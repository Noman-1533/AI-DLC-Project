import type { ScenarioScale } from '../../../shared/training-scenario/training-scenario';

/** Prototype rule R-11: the simulated pour advances one step every 34 ms. */
export const TICK_MS = 34;
/** R-11: each step is at least 0.4 % of the reference weight… */
const MIN_STEP_FRACTION = 0.004;
/** …or 5.5 % of what remains, whichever is larger (fast first, then easing in). */
const REMAINING_FRACTION = 0.055;

export interface ScaleReading {
  /** Net weight (gross − tare) in integer mg, rounded to the scale resolution. May be negative. */
  weightMg: number;
  /** False while the simulated weight is still moving. */
  isStable: boolean;
  /** True when the requested weight was above capacity and the reading is held at capacity. */
  isOverCapacity: boolean;
}

/**
 * TRAINING-ONLY weight model of one dummy scale (DB-4). Reimplemented from the prototype's
 * described behaviour (WB-20), not copied.
 *
 * There is no timer: every call passes the current time, and the model replays the 34 ms steps
 * that have elapsed since it last moved. Under a fake clock it is therefore exact and repeatable.
 */
export class SimulatedScale {
  /** Gross weight in mg; fractional while moving, an integer once settled. */
  private grossMg = 0;
  private tareMg = 0;
  /** Gross weight being moved towards; null when stable. */
  private targetGrossMg: number | null = null;
  /** Net weight the 0.4 % minimum step is taken of (plan decision 4). */
  private referenceMg = 0;
  /** The requested load is above capacity; reported only once the gross reaches capacity. */
  private overloadRequested = false;
  private lastStepAt = 0;

  constructor(readonly config: ScenarioScale) {}

  read(now: number): ScaleReading {
    this.advance(now);
    return {
      weightMg: this.displayedGrossMg() - this.tareMg,
      isStable: this.targetGrossMg === null,
      isOverCapacity: this.overloadRequested && this.grossMg >= this.config.capacityMg,
    };
  }

  /** Zero the scale: the current (displayed) gross weight becomes the tare. */
  tare(now: number): ScaleReading {
    this.advance(now);
    this.tareMg = this.displayedGrossMg();
    return this.read(now);
  }

  /** Ramp to a net weight (dispense, overshoot). A call during a ramp retargets from here. */
  moveTo(netMg: number, now: number): ScaleReading {
    this.advance(now);
    const target = this.clampGross(this.tareMg + netMg);
    this.referenceMg = Math.abs(netMg);
    if (target === this.grossMg) {
      this.targetGrossMg = null;
    } else {
      this.targetGrossMg = target;
      this.lastStepAt = now;
    }
    return this.read(now);
  }

  /** Ease the weight down by `amountMg` (material removed). */
  remove(amountMg: number, now: number): ScaleReading {
    return this.moveTo(this.read(now).weightMg - amountMg, now);
  }

  /** Jump straight to a net weight, stable at once (boundary tests). */
  setWeight(netMg: number, now: number): ScaleReading {
    this.advance(now);
    this.grossMg = this.clampGross(this.tareMg + netMg);
    this.targetGrossMg = null;
    return this.read(now);
  }

  private advance(now: number): void {
    if (this.targetGrossMg === null) return;
    const ticks = Math.floor((now - this.lastStepAt) / TICK_MS);
    for (let i = 0; i < ticks && this.targetGrossMg !== null; i++) {
      this.step(this.targetGrossMg);
    }
    this.lastStepAt += ticks * TICK_MS;
  }

  private step(target: number): void {
    const remaining = target - this.grossMg;
    const size = Math.max(
      MIN_STEP_FRACTION * this.referenceMg,
      REMAINING_FRACTION * Math.abs(remaining),
    );
    if (Math.abs(remaining) <= Math.max(size, this.config.resolutionMg / 2)) {
      this.grossMg = target; // settle exactly on the target
      this.targetGrossMg = null;
      return;
    }
    this.grossMg += Math.sign(remaining) * size;
  }

  /** Gross is physically 0 … capacity; a request above capacity is held there and flagged. */
  private clampGross(grossMg: number): number {
    this.overloadRequested = grossMg > this.config.capacityMg;
    return Math.min(Math.max(grossMg, 0), this.config.capacityMg);
  }

  /** What the indicator shows: gross rounded to the scale resolution, integer mg (NFR-6). */
  private displayedGrossMg(): number {
    const resolution = this.config.resolutionMg;
    return Math.round(this.grossMg / resolution) * resolution;
  }
}
