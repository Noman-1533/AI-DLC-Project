import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { DomainError } from '../../../shared/errors/domain-error';
import { readScenario } from '../../../shared/training-scenario/training-scenario';
import { ScaleDto, ScaleListDto, ScaleStatusDto, WeightReadingDto } from './dto/scale.dto';
import { ScaleReading, SimulatedScale } from './simulated-scale';

/** Prototype rule R-12: "Simulate overshoot" lands at target + 4.8 × tolerance. */
export const OVERSHOOT_TOLERANCE_FACTOR = 4.8;

/**
 * Dummy Scale (DB-4): the station's two scales, built from the single scenario file, each with its
 * own in-memory weight model (IR-14). Training substitute; state lives for the process or until
 * the training reset.
 */
@Injectable()
export class DummyScaleService {
  private scales = new Map<string, SimulatedScale>();

  constructor(@Inject(CLOCK) private readonly clock: Clock) {
    this.reset();
  }

  listScales(): ScaleListDto {
    return { items: [...this.scales.values()].map((s) => toScaleDto(s)) };
  }

  getStatus(scaleId: string): ScaleStatusDto {
    const reading = this.scale(scaleId).read(this.clock.now());
    return { scaleId, online: true, isStable: reading.isStable };
  }

  readWeight(scaleId: string): WeightReadingDto {
    const scale = this.scale(scaleId);
    const now = this.clock.now();
    return toReadingDto(scaleId, scale.read(now), now);
  }

  tare(scaleId: string): WeightReadingDto {
    return this.apply(scaleId, (scale, now) => scale.tare(now));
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

  /** Training reset: every scale back to 0 g gross, no tare, stable. */
  reset(): void {
    const scales = readScenario().devices.scales;
    this.scales = new Map(scales.map((config) => [config.scaleId, new SimulatedScale(config)]));
  }

  private apply(
    scaleId: string,
    action: (scale: SimulatedScale, now: number) => ScaleReading,
  ): WeightReadingDto {
    const scale = this.scale(scaleId);
    const now = this.clock.now();
    return toReadingDto(scaleId, action(scale, now), now);
  }

  private scale(scaleId: string): SimulatedScale {
    const scale = this.scales.get(scaleId);
    if (!scale) {
      throw new DomainError('SCALE_NOT_FOUND', `Scale ${scaleId} not found`, { scaleId });
    }
    return scale;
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
