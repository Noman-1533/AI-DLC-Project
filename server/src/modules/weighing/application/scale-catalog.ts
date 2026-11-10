import { Inject, Injectable } from '@nestjs/common';
import { SCALE_GATEWAY, type ScaleGateway } from '../../scale-gateway/scale.gateway';
import { describeScale, type ScaleInfo, type ScaleSelection } from '../domain/scale-selection';

/**
 * The station's scales (ids, classes, capacities) as reported by SCALE_GATEWAY.listScales. This is
 * device configuration, not live data, so the first successful answer is kept: the 10 Hz live view
 * then needs one scale call (the reading), not two. A failed lookup is not kept and is retried.
 */
@Injectable()
export class ScaleCatalog {
  private scales: ScaleInfo[] | null = null;

  constructor(@Inject(SCALE_GATEWAY) private readonly gateway: ScaleGateway) {}

  /** Raises SCALE_UNAVAILABLE when the list cannot be read and nothing is known yet. */
  async list(): Promise<ScaleInfo[]> {
    if (this.scales === null) {
      const scales = await this.gateway.listScales();
      this.scales = scales.map(({ scaleId, class: scaleClass, capacityMg }) => ({
        scaleId,
        class: scaleClass,
        capacityMg,
      }));
    }
    return this.scales;
  }

  /** Label, unit and capacity of each known scale, by id. */
  async describe(): Promise<Map<string, ScaleSelection>> {
    return new Map((await this.list()).map((s) => [s.scaleId, describeScale(s)]));
  }
}
