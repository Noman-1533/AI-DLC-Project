import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error';
import { SCALE_GATEWAY, type ScaleGateway } from '../../scale-gateway/scale.gateway';

/** The outcome of the automatic tare when a component becomes ACTIVE (bolt 010 model decision 1). */
export type TareOutcome =
  | { seq: number; scaleId: string; ok: true }
  | { seq: number; scaleId: string; ok: false; errorCode: string };

/**
 * Story 004 AC1 / FR-7 AC2: tare the scale whenever a component becomes ACTIVE (start, resume, the
 * next component after a confirm), so weighed-now starts at 0. Always AFTER the commit and never
 * fatal: a failure is reported in the answer and logged as a warning, and the operator re-tares
 * (F2). The automatic tare writes no audit event.
 */
@Injectable()
export class ActivationTare {
  private readonly logger = new Logger(ActivationTare.name);

  constructor(@Inject(SCALE_GATEWAY) private readonly gateway: ScaleGateway) {}

  async tare(component: { seq: number; scaleId: string }): Promise<TareOutcome> {
    const { seq, scaleId } = component;
    try {
      await this.gateway.tare(scaleId);
      return { seq, scaleId, ok: true };
    } catch (error) {
      const errorCode = error instanceof DomainError ? error.code : 'SCALE_UNAVAILABLE';
      this.logger.warn(`Tare on activation failed: seq ${seq} ${scaleId} ${errorCode}`);
      return { seq, scaleId, ok: false, errorCode };
    }
  }
}
