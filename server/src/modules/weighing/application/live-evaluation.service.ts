import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import { SCALE_GATEWAY, type ScaleGateway } from '../../scale-gateway/scale.gateway';
import { identityBlock } from '../domain/component-command-policy';
import type { ScaleSelection } from '../domain/scale-selection';
import { activeComponent, type VerificationState } from '../domain/weighing-session';
import { evaluate, type Evaluation } from '../domain/weight-evaluation';
import { SessionRepository } from '../infrastructure/session.repository';
import { ScaleCatalog } from './scale-catalog';

export interface LiveView {
  sessionId: string;
  activeSeq: number;
  verification: { state: VerificationState; scannedCode: string | null; at: string | null };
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

/** Every component is CONFIRMED and the batch awaits completion (bolt 014): nothing to read. */
export interface LiveViewDone {
  sessionId: string;
  activeSeq: null;
  verification: null;
  scale: null;
  reading: null;
  evaluation: null;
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
    private readonly config: AppConfig,
    @Inject(SCALE_GATEWAY) private readonly gateway: ScaleGateway,
  ) {}

  async live(sessionId: string): Promise<LiveView | LiveViewDone> {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new DomainError('SESSION_NOT_FOUND', 'Session not found', { sessionId });
    if (session.status !== 'ACTIVE') {
      throw new DomainError('SESSION_NOT_ACTIVE', 'Session is not active', {
        sessionId,
        status: session.status,
      });
    }
    const active = activeComponent(session.components);
    if (!active) {
      // Bolt 010 design decision 7: all confirmed, the session stays ACTIVE until completion.
      return {
        sessionId,
        activeSeq: null,
        verification: null,
        scale: null,
        reading: null,
        evaluation: null,
      };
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
      verification: {
        state: active.verification.state,
        scannedCode: active.verification.scannedCode,
        at: active.verification.at?.toISOString() ?? null,
      },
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
        identity: identityBlock(active.verification, this.config.requireDyestuffScan),
        reading,
      }),
    };
  }
}

/** The gateway's error code; anything unexpected counts as the scale being unavailable. */
function codeOf(reason: unknown): string {
  return reason instanceof DomainError ? reason.code : 'SCALE_UNAVAILABLE';
}
