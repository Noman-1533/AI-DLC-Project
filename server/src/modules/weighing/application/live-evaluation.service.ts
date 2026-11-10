import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error';
import { SCALE_GATEWAY, type ScaleGateway } from '../../scale-gateway/scale.gateway';
import type { ScaleSelection } from '../domain/scale-selection';
import { activeComponent } from '../domain/weighing-session';
import { evaluate, type Evaluation } from '../domain/weight-evaluation';
import { SessionRepository } from '../infrastructure/session.repository';
import { ScaleCatalog } from './scale-catalog';

export interface LiveView {
  sessionId: string;
  activeSeq: number;
  scale: {
    scaleId: string;
    label: string | null;
    uom: string | null;
    capacityMg: number | null;
    online: boolean;
    errorCode: string | null;
  };
  reading: { weightMg: number; stable: boolean; at: string } | null;
  evaluation: Evaluation;
}

/**
 * Story 003: the active component's live reading and its evaluation, polled ~10 Hz by the Weigh
 * screen. An unavailable scale is a STATE of this answer (200, ADR-001), never a fallback to the
 * other scale (story 002 edge case).
 */
@Injectable()
export class LiveEvaluationService {
  private readonly logger = new Logger(LiveEvaluationService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly scales: ScaleCatalog,
    @Inject(SCALE_GATEWAY) private readonly gateway: ScaleGateway,
  ) {}

  async live(sessionId: string): Promise<LiveView> {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new DomainError('SESSION_NOT_FOUND', 'Session not found', { sessionId });
    const active = session.status === 'ACTIVE' ? activeComponent(session.components) : null;
    if (!active) {
      throw new DomainError('SESSION_NOT_ACTIVE', 'Session is not active', {
        sessionId,
        status: session.status,
      });
    }

    const [described, read] = await Promise.allSettled([
      this.scales.describe(),
      this.gateway.readWeight(active.scaleId),
    ]);
    const scale: ScaleSelection | undefined =
      described.status === 'fulfilled' ? described.value.get(active.scaleId) : undefined;
    const errorCode =
      read.status === 'rejected'
        ? codeOf(read.reason)
        : described.status === 'rejected'
          ? codeOf(described.reason)
          : scale === undefined
            ? 'SCALE_NOT_FOUND'
            : null;
    const reading = errorCode === null && read.status === 'fulfilled' ? read.value : null;
    if (reading) {
      this.logger.debug(`${sessionId} seq ${active.seq} ${active.scaleId} ${reading.weightMg} mg`);
    }

    return {
      sessionId,
      activeSeq: active.seq,
      scale: {
        scaleId: active.scaleId,
        label: scale?.label ?? null,
        uom: scale?.uom ?? null,
        capacityMg: scale?.capacityMg ?? null,
        online: reading !== null,
        errorCode,
      },
      reading: reading
        ? { weightMg: reading.weightMg, stable: reading.isStable, at: reading.timestamp }
        : null,
      evaluation: evaluate({
        targetMg: active.targetMg,
        toleranceMg: active.toleranceMg,
        capacityMg: scale?.capacityMg ?? 0,
        containerMissing: active.containerId === null,
        reading,
      }),
    };
  }
}

/** The gateway's error code; anything unexpected counts as the scale being unavailable. */
function codeOf(reason: unknown): string {
  return reason instanceof DomainError ? reason.code : 'SCALE_UNAVAILABLE';
}
