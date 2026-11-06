import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { DomainError } from '../../../shared/errors/domain-error';
import { readScenario } from '../../../shared/training-scenario/training-scenario';
import { ScaleDto, ScaleListDto, ScaleStatusDto, WeightReadingDto } from './dto/scale.dto';
import { ScaleFaultStateDto } from './dto/scale-sim.dto';
import { ScaleFault } from './scale-fault';
import { ScaleReading, SimulatedScale } from './simulated-scale';

/** Prototype rule R-12: "Simulate overshoot" lands at target + 4.8 × tolerance. */
export const OVERSHOOT_TOLERANCE_FACTOR = 4.8;

/**
 * Dummy Scale (DB-4): the station's two scales, built from the single scenario file, each with its
 * own in-memory weight model (IR-14) and its own training fault switches (DB-6). Training
 * substitute; state lives for the process or until the training reset.
 */
@Injectable()
export class DummyScaleService {
  private scales = new Map<string, SimulatedScale>();
  private faults = new Map<string, ScaleFault>();

  constructor(@Inject(CLOCK) private readonly clock: Clock) {
    this.reset();
  }

  listScales(): ScaleListDto {
    return { items: [...this.scales.values()].map((s) => toScaleDto(s)) };
  }

  /** Offline → `online: false`. Stale → still online: a stopped indicator doesn't know it. */
  getStatus(scaleId: string): ScaleStatusDto {
    const scale = this.scale(scaleId);
    const fault = this.fault(scaleId);
    if (fault.offline) return { scaleId, online: false, isStable: false };
    const isStable = fault.frozenReading?.isStable ?? scale.read(this.clock.now()).isStable;
    return { scaleId, online: true, isStable };
  }

  readWeight(scaleId: string): WeightReadingDto {
    return this.visible(scaleId, this.liveReading(scaleId));
  }

  /** While stale the tare reaches the live model, but the frozen reading stays (plan, section 4). */
  tare(scaleId: string): WeightReadingDto {
    this.assertOnline(scaleId);
    const live = this.apply(scaleId, (scale, now) => scale.tare(now));
    return this.visible(scaleId, live);
  }

  dispense(scaleId: string, landingMg: number): WeightReadingDto {
    return this.apply(scaleId, (scale, now) => scale.moveTo(landingMg, now));
  }

  overshoot(scaleId: string, targetMg: number, toleranceMg: number): WeightReadingDto {
    const landingMg = targetMg + Math.round(OVERSHOOT_TOLERANCE_FACTOR * toleranceMg);
    return this.apply(scaleId, (scale, now) => scale.moveTo(landingMg, now));
  }

  setWeight(scaleId: string, weightMg: number): WeightReadingDto {
    return this.apply(scaleId, (scale, now) => scale.setWeight(weightMg, now));
  }

  remove(scaleId: string, weightMg: number): WeightReadingDto {
    return this.apply(scaleId, (scale, now) => scale.remove(weightMg, now));
  }

  getFault(scaleId: string): ScaleFaultStateDto {
    const fault = this.fault(scaleId);
    return { scaleId, offline: fault.offline, stale: fault.stale };
  }

  /** TRAINING ONLY (DB-6): switch a scale offline and/or stale, or back. Omitted switches stay. */
  setFault(scaleId: string, change: { offline?: boolean; stale?: boolean }): ScaleFaultStateDto {
    const fault = this.fault(scaleId);
    if (change.offline === undefined && change.stale === undefined) {
      throw new DomainError('VALIDATION_FAILED', 'Request validation failed', {
        fields: [{ field: 'offline', constraints: ['send offline and/or stale'] }],
      });
    }
    if (change.offline !== undefined) fault.offline = change.offline;
    if (change.stale !== undefined) fault.setStale(change.stale, () => this.liveReading(scaleId));
    return this.getFault(scaleId);
  }

  /** Training reset: every scale back to 0 g gross, no tare, stable, no fault. */
  reset(): void {
    const scales = readScenario().devices.scales;
    this.scales = new Map(scales.map((config) => [config.scaleId, new SimulatedScale(config)]));
    this.faults = new Map(scales.map((config) => [config.scaleId, new ScaleFault()]));
  }

  private apply(
    scaleId: string,
    action: (scale: SimulatedScale, now: number) => ScaleReading,
  ): WeightReadingDto {
    const scale = this.scale(scaleId);
    const now = this.clock.now();
    return toReadingDto(scaleId, action(scale, now), now);
  }

  private liveReading(scaleId: string): WeightReadingDto {
    return this.apply(scaleId, (scale, now) => scale.read(now));
  }

  /** What a WeighingMS read sees: 503 while offline, the frozen reading while stale. */
  private visible(scaleId: string, live: WeightReadingDto): WeightReadingDto {
    this.assertOnline(scaleId);
    return this.fault(scaleId).frozenReading ?? live;
  }

  private assertOnline(scaleId: string): void {
    if (this.fault(scaleId).offline) {
      throw new DomainError('SCALE_UNAVAILABLE', `Scale ${scaleId} is unavailable`, {
        scaleId,
        reason: 'offline',
      });
    }
  }

  private scale(scaleId: string): SimulatedScale {
    const scale = this.scales.get(scaleId);
    if (!scale) {
      throw new DomainError('SCALE_NOT_FOUND', `Scale ${scaleId} not found`, { scaleId });
    }
    return scale;
  }

  private fault(scaleId: string): ScaleFault {
    this.scale(scaleId);
    return this.faults.get(scaleId) as ScaleFault;
  }
}

function toScaleDto({ config }: SimulatedScale): ScaleDto {
  return {
    scaleId: config.scaleId,
    class: config.class,
    capacityMg: config.capacityMg,
    resolutionMg: config.resolutionMg,
  };
}

function toReadingDto(scaleId: string, reading: ScaleReading, now: number): WeightReadingDto {
  return { scaleId, ...reading, timestamp: new Date(now).toISOString() };
}
