import type { WeightReadingDto } from './dto/scale.dto';

/**
 * TRAINING-ONLY fault switches of one dummy scale (DB-6, story 003, plan decision 1).
 * A fault is a view in front of the weight model, never a change to it: the model keeps running,
 * so clearing the fault shows the current simulated weight (story 003 AC5).
 */
export class ScaleFault {
  /** Offline: weight and tare answer 503; status reports offline. */
  offline = false;
  /** Stale: the last reading before the switch, served unchanged (a stopped indicator). */
  private frozen: WeightReadingDto | null = null;

  get stale(): boolean {
    return this.frozen !== null;
  }

  get frozenReading(): WeightReadingDto | null {
    return this.frozen;
  }

  /** Turning stale on freezes the current reading; turning it on again keeps the first freeze. */
  setStale(on: boolean, current: () => WeightReadingDto): void {
    if (!on) this.frozen = null;
    else if (this.frozen === null) this.frozen = current();
  }
}
