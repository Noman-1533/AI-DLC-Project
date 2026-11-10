import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import { StationBatchService } from '../../batches/application/station-batch.service';
import { selectScale } from '../domain/scale-selection';
import {
  alignStates,
  decideStart,
  resumeEvents,
  startComponents,
  type RecipeLine,
} from '../domain/weighing-session';
import { OperatorRecord, OperatorRepository } from '../infrastructure/operator.repository';
import {
  OpenSessionExistsError,
  SessionRepository,
  StoredSession,
} from '../infrastructure/session.repository';
import { ScaleCatalog } from './scale-catalog';
import { SessionView, toSessionView } from './session-view';

export interface StartResult {
  view: SessionView;
  /** True when a new session was created (201); false for a resume (200). */
  created: boolean;
}

/**
 * Story 001: start or resume the weighing of a selected batch (technical design, start flow).
 * Nothing is written until the operator, the scales and the selection have all been checked.
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly operators: OperatorRepository,
    private readonly batches: StationBatchService,
    private readonly scales: ScaleCatalog,
    private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  listOperators(): Promise<OperatorRecord[]> {
    return this.operators.list();
  }

  async start(batchId: string, operatorId: string): Promise<StartResult> {
    const operator = await this.operators.findById(operatorId);
    if (!operator) {
      throw new DomainError('OPERATOR_NOT_FOUND', `Operator ${operatorId} not found`, {
        operatorId,
      });
    }
    const latest = await this.sessions.findLatestByBatch(batchId);
    if (decideStart(latest) === 'refuse') {
      throw new DomainError('BATCH_ALREADY_WEIGHED', 'Batch already weighed', {
        batchId,
        sessionId: latest?.sessionId,
      });
    }

    const scales = await this.scales.list(); // before the selection: a 503 here changes nothing
    const selection = await this.batches.select(batchId); // RELEASED → WEIGHING, or resume

    if (latest !== null) return { view: await this.resume(latest, operator), created: false };

    const lines: RecipeLine[] = selection.recipe.items.map((l) => ({
      seq: l.seq,
      dyestuffCode: l.dyestuffCode,
      name: l.name,
      uom: l.uom,
      lotNo: l.lotNo,
      containerId: l.containerId,
      tareMg: l.tareMg,
      targetMg: l.targetMg,
      toleranceMg: l.toleranceMg,
    }));
    const threshold = this.config.scaleThresholdMg;
    const components = startComponents(
      lines,
      (l) => selectScale(l.seq, l.targetMg, threshold, scales).scaleId,
    );
    try {
      const session = await this.sessions.create(
        {
          batchId: selection.batch.batchId,
          operatorId,
          batch: {
            orderNo: selection.batch.orderNo,
            machine: selection.batch.machine,
            shade: selection.batch.shade,
          },
          startedAt: new Date(this.clock.now()),
          components,
        },
        { type: 'SESSION_STARTED', operatorId, payload: { activeSeq: components[0].seq } },
      );
      this.logger.log(`Session ${session.sessionId} started: ${batchId}, operator ${operatorId}`);
      return { view: await this.view(session, operator, false), created: true };
    } catch (error) {
      if (!(error instanceof OpenSessionExistsError)) throw error;
      // Lost a race with another start of the same batch (ADR-002): continue the winner's session.
      const winner = await this.sessions.findLatestByBatch(batchId);
      if (winner === null) throw error;
      return { view: await this.resume(winner, operator), created: false };
    }
  }

  async get(sessionId: string): Promise<SessionView> {
    const session = await this.sessions.findById(sessionId);
    if (!session) {
      throw new DomainError('SESSION_NOT_FOUND', 'Session not found', { sessionId });
    }
    const operator = await this.operators.findById(session.operatorId);
    return this.view(session, operator!, false); // FK guarantees the operator exists
  }

  private async resume(session: StoredSession, operator: OperatorRecord): Promise<SessionView> {
    const components = alignStates(session.components);
    const events = resumeEvents(session.operatorId, operator.operatorId, components);
    const saved = await this.sessions.saveResume(
      session,
      operator.operatorId,
      components,
      events,
      new Date(this.clock.now()),
    );
    this.logger.log(
      `Session ${session.sessionId} resumed: ${session.batchId}, operator ${operator.operatorId}` +
        (session.operatorId === operator.operatorId ? '' : ` (was ${session.operatorId})`),
    );
    return this.view(saved, operator, true);
  }

  private async view(
    session: StoredSession,
    operator: OperatorRecord,
    isResume: boolean,
  ): Promise<SessionView> {
    return toSessionView(session, operator, await this.scales.describe(), isResume);
  }
}
