import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import { SCALE_GATEWAY, type ScaleGateway } from '../../scale-gateway/scale.gateway';
import { identityBlock } from '../domain/component-command-policy';
import type { ScaleSelection } from '../domain/scale-selection';
import {
  activeComponent,
  liveTransition,
  type SessionComponent,
  type VerificationState,
} from '../domain/weighing-session';
import { evaluate, type Evaluation } from '../domain/weight-evaluation';
import { SessionRepository } from '../infrastructure/session.repository';
import { ScaleCatalog } from './scale-catalog';

export interface LiveView {
  sessionId: string;
  activeSeq: number;
  verification: { state: VerificationState; scannedCode: string | null; at: string | null };
  /** "OVERRIDE REQUESTED — AWAITING SUPERVISOR" while set (story 009 AC6). */
  overrideRequest: { requestedAt: string; operatorId: string } | null;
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
  overrideRequest: null;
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
    @Inject(CLOCK) private readonly clock: Clock,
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
        overrideRequest: null,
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

    const evaluation = evaluate({
      targetMg: active.targetMg,
      toleranceMg: active.toleranceMg,
      capacityMg: scale?.capacityMg ?? 0,
      containerMissing: active.containerId === null,
      identity: identityBlock(active.verification, this.config.requireDyestuffScan),
      reading,
    });
    const requestShown = await this.applyTransitions(
      session.sessionId,
      session.batchId,
      session.operatorId,
      active,
      evaluation,
    );

    return {
      sessionId,
      activeSeq: active.seq,
      overrideRequest:
        requestShown && active.overrideRequest
          ? {
              requestedAt: active.overrideRequest.requestedAt.toISOString(),
              operatorId: active.overrideRequest.operatorId,
            }
          : null,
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
      evaluation,
    };
  }

  /**
   * Story 008 AC6 / model decision 2: the live view is the one place that sees every reading, so
   * it opens an overshoot episode on the first OVER reading (one OVERSHOOT event, even with several
   * screens polling), closes it when the weight leaves OVER, and drops an override request once the
   * weight is back in the band. Writes happen only on these transitions; a failed write never
   * breaks the live answer. Returns whether the override request is still shown.
   */
  private async applyTransitions(
    sessionId: string,
    batchId: string,
    operatorId: string,
    active: SessionComponent,
    evaluation: Evaluation,
  ): Promise<boolean> {
    const t = liveTransition(active, evaluation.zone);
    try {
      if (t.openEpisode) {
        const opened = await this.sessions.openOvershoot(
          sessionId,
          active.seq,
          {
            type: 'OVERSHOOT',
            operatorId,
            payload: {
              seq: active.seq,
              weightMg: evaluation.surplusMg + evaluation.targetMg,
              surplusMg: evaluation.surplusMg,
              surplusPctTenths: evaluation.surplusPctTenths,
            },
          },
          new Date(this.clock.now()),
        );
        if (opened) {
          this.logger.log(
            `Overshoot: ${batchId} seq ${active.seq} surplus ${evaluation.surplusMg} mg ` +
              `(${evaluation.surplusPctTenths / 10} %)`,
          );
        }
      }
      if (t.closeEpisode || t.dropRequest) {
        await this.sessions.clearLiveState(sessionId, active.seq, {
          episode: t.closeEpisode,
          request: t.dropRequest,
        });
      }
    } catch (error) {
      this.logger.warn(
        `Live state not updated for ${batchId} seq ${active.seq}: ${error instanceof Error ? error.message : 'error'}`,
      );
    }
    return !t.dropRequest;
  }
}

/** The gateway's error code; anything unexpected counts as the scale being unavailable. */
function codeOf(reason: unknown): string {
  return reason instanceof DomainError ? reason.code : 'SCALE_UNAVAILABLE';
}
