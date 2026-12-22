import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import { StationBatchService } from '../../batches/application/station-batch.service';
import {
  SCALE_GATEWAY,
  type ScaleGateway,
  type WeightReading,
} from '../../scale-gateway/scale.gateway';
import {
  checkSequence,
  identityBlock,
  scanOutcome,
  type ScanOutcome,
} from '../domain/component-command-policy';
import type { WeighingRecordDraft } from '../domain/weighing-record';
import {
  abandonComponent,
  confirmComponent,
  withVerification,
  type SessionComponent,
  type SessionEvent,
  type VerificationState,
} from '../domain/weighing-session';
import { evaluate } from '../domain/weight-evaluation';
import { OperatorRepository } from '../infrastructure/operator.repository';
import {
  ComponentChangedError,
  SessionRepository,
  type StoredSession,
} from '../infrastructure/session.repository';
import { WeighingRecordRepository } from '../infrastructure/weighing-record.repository';
import { ActivationTare, type TareOutcome } from './activation-tare';
import { ScaleCatalog } from './scale-catalog';
import { toSessionView, type SessionView } from './session-view';

export interface ReadingView {
  weightMg: number;
  stable: boolean;
  at: string;
}

export interface RetareResult {
  seq: number;
  scaleId: string;
  reading: ReadingView;
}

export interface VerificationView {
  state: VerificationState;
  scannedCode: string | null;
  at: string | null;
}

export interface VerifyResult {
  outcome: ScanOutcome;
  scannedCode: string;
  expectedCode: string;
  verification: VerificationView;
}

export interface RecordView extends Omit<WeighingRecordDraft, 'operatorId' | 'confirmedAt'> {
  operator: { operatorId: string; name: string; shift: string };
  confirmedAt: string;
}

export interface ConfirmResult {
  record: RecordView;
  session: SessionView;
  /** The next component's tare (after the commit); null when the last component was confirmed. */
  nextTare: TareOutcome | null;
}

export interface QuitResult {
  seq: number;
  /** The weight on the scale when the component was quit; null when the scale did not answer. */
  discardedMg: number | null;
  session: SessionView;
}

/**
 * Bolt 010: the operator's commands on the ACTIVE component - re-tare (story 004), verify scan
 * (005), confirm (006) and quit (007). Each one: load → sequence checks → device call (never
 * inside a transaction) → domain decision → one transaction → post-commit tare → answer.
 * A refusal for sequence (409) or for the device (503) writes nothing.
 */
@Injectable()
export class ComponentCommandsService {
  private readonly logger = new Logger(ComponentCommandsService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly records: WeighingRecordRepository,
    private readonly operators: OperatorRepository,
    private readonly batches: StationBatchService,
    private readonly scales: ScaleCatalog,
    private readonly activationTare: ActivationTare,
    private readonly config: AppConfig,
    @Inject(SCALE_GATEWAY) private readonly gateway: ScaleGateway,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Story 004: tare the active component's scale again (F2). Allowed in every zone. */
  async retare(sessionId: string, seq: number): Promise<RetareResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    const reading = await this.device(() => this.gateway.tare(component.scaleId));
    await this.sessions.save(
      session,
      session.components,
      [
        {
          type: 'RETARE',
          operatorId: session.operatorId,
          payload: { seq, scaleId: component.scaleId },
        },
      ],
      this.now(),
    );
    this.logger.log(`Re-tare: ${session.batchId} seq ${seq} ${component.scaleId}`);
    return { seq, scaleId: component.scaleId, reading: readingView(reading) };
  }

  /** Story 005: is the scanned code the active component's dyestuff? The last scan wins. */
  async verify(sessionId: string, seq: number, code: string): Promise<VerifyResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    const scannedCode = code.trim();
    const expectedCode = component.dyestuffCode;
    const knownBatchIds = await this.knownBatchIds(session, scannedCode);
    const outcome = scanOutcome(expectedCode, scannedCode, (c) => knownBatchIds.has(c));
    if (outcome === 'NOT_A_DYESTUFF_CODE') {
      return {
        outcome,
        scannedCode,
        expectedCode,
        verification: verificationView(component.verification),
      };
    }

    const at = this.now();
    const verification = { state: outcome, scannedCode, at };
    await this.saveOrConflict(
      session,
      seq,
      withVerification(session.components, seq, verification),
      [
        outcome === 'VERIFIED'
          ? {
              type: 'SCAN_VERIFIED',
              operatorId: session.operatorId,
              payload: { seq, code: scannedCode },
            }
          : {
              type: 'SCAN_MISMATCH',
              operatorId: session.operatorId,
              payload: { seq, scannedCode, expectedCode },
            },
      ],
      at,
    );
    if (outcome === 'VERIFIED') {
      this.logger.log(`Scan verified: ${session.batchId} seq ${seq} ${scannedCode}`);
    } else {
      this.logger.log(
        `Scan mismatch: ${session.batchId} seq ${seq} scanned ${scannedCode}, expected ${expectedCode}`,
      );
    }
    return { outcome, scannedCode, expectedCode, verification: verificationView(verification) };
  }

  /**
   * Story 006 (FR-13, T-05): the server re-reads the scale and decides; the client sends no weight.
   * The record, the CONFIRMED state, the next ACTIVE component and the event commit together.
   */
  async confirm(sessionId: string, seq: number): Promise<ConfirmResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    if (component.containerId === null) {
      throw new DomainError('CONTAINER_MISSING', 'No container is assigned to this component', {
        seq,
      });
    }
    if (identityBlock(component.verification, this.config.requireDyestuffScan) !== null) {
      throw new DomainError('IDENTITY_NOT_VERIFIED', 'The dyestuff is not verified', {
        seq,
        expectedCode: component.dyestuffCode,
        verification: component.verification.state,
      });
    }

    const reading = await this.device(() => this.gateway.readWeight(component.scaleId));
    const capacityMg = await this.device(async () => {
      const scale = (await this.scales.describe()).get(component.scaleId);
      if (!scale) {
        throw new DomainError('SCALE_NOT_FOUND', 'Scale not found', { scaleId: component.scaleId });
      }
      return scale.capacityMg;
    });
    const evaluation = evaluate({
      targetMg: component.targetMg,
      toleranceMg: component.toleranceMg,
      capacityMg,
      reading,
    });
    if (evaluation.blockedBy !== null) {
      await this.refuseWeight(session, component, reading, capacityMg, evaluation);
    }

    const at = this.now();
    const confirmation = confirmComponent(
      session.components,
      seq,
      { weightMg: reading.weightMg, stable: reading.isStable },
      {
        recordId: randomUUID(),
        sessionId,
        batchId: session.batchId,
        operatorId: session.operatorId,
        confirmedAt: at,
      },
    );
    const saved = await this.saveOrConflict(
      session,
      seq,
      confirmation.components,
      [confirmation.event],
      at,
      confirmation.record,
    );
    this.logger.log(
      `Component confirmed: ${session.batchId} seq ${seq} record ${confirmation.record.recordId} ` +
        `${reading.weightMg} mg`,
    );

    const nextTare = confirmation.next ? await this.activationTare.tare(confirmation.next) : null;
    const { view, operator } = await this.view(saved);
    return { record: recordView(confirmation.record, operator), session: view, nextTare };
  }

  /** Story 007 (D-07): leave the active component; it stays ACTIVE for a later resume. */
  async quit(sessionId: string, seq: number): Promise<QuitResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    let discardedMg: number | null = null;
    try {
      discardedMg = (await this.gateway.readWeight(component.scaleId)).weightMg;
    } catch {
      discardedMg = null; // the operator must always be able to leave (model decision 4)
    }
    const abandoned = abandonComponent(session.components, seq, discardedMg, session.operatorId);
    const saved = await this.saveOrConflict(
      session,
      seq,
      abandoned.components,
      [abandoned.event],
      this.now(),
    );
    this.logger.log(`Quit: ${session.batchId} seq ${seq}, discarded ${discardedMg ?? '?'} mg`);
    return { seq, discardedMg, session: (await this.view(saved)).view };
  }

  /** Loads the session and runs the common sequence checks (404 / 409). */
  private async loadActive(
    sessionId: string,
    seq: number,
  ): Promise<{ session: StoredSession; component: SessionComponent }> {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new DomainError('SESSION_NOT_FOUND', 'Session not found', { sessionId });
    const check = checkSequence(session, seq);
    if (check.ok) return { session, component: check.component };
    switch (check.code) {
      case 'SESSION_NOT_ACTIVE':
        throw new DomainError('SESSION_NOT_ACTIVE', 'Session is not active', {
          sessionId,
          status: session.status,
        });
      case 'COMPONENT_NOT_FOUND':
        throw new DomainError('COMPONENT_NOT_FOUND', 'Component not found', { sessionId, seq });
      case 'ALREADY_CONFIRMED':
        throw await this.alreadyConfirmed(sessionId, seq);
      case 'OUT_OF_SEQUENCE':
        throw new DomainError('OUT_OF_SEQUENCE', 'This component is not the active one', {
          seq,
          activeSeq: check.activeSeq,
        });
    }
  }

  private async alreadyConfirmed(sessionId: string, seq: number): Promise<DomainError> {
    const record = await this.records.findBySessionAndSeq(sessionId, seq);
    return new DomainError('ALREADY_CONFIRMED', 'This component is already confirmed', {
      seq,
      recordId: record?.recordId ?? null,
    });
  }

  /** A 422 for the weight: logged as CONFIRM_BLOCKED (model decision 3), no record. */
  private async refuseWeight(
    session: StoredSession,
    component: SessionComponent,
    reading: WeightReading,
    capacityMg: number,
    evaluation: ReturnType<typeof evaluate>,
  ): Promise<never> {
    const seq = component.seq;
    const reason = evaluation.blockedBy === 'OUT_OF_RANGE' ? 'OUT_OF_RANGE' : 'OUT_OF_TOLERANCE';
    await this.sessions.save(
      session,
      session.components,
      [
        {
          type: 'CONFIRM_BLOCKED',
          operatorId: session.operatorId,
          payload: { seq, weightMg: reading.weightMg, reason },
        },
      ],
      this.now(),
    );
    this.logger.log(
      `Confirm blocked: ${session.batchId} seq ${seq} ${reason} ${reading.weightMg} mg`,
    );
    if (reason === 'OUT_OF_RANGE') {
      throw new DomainError('OUT_OF_RANGE', 'The reading is outside the scale range', {
        seq,
        weightMg: reading.weightMg,
        capacityMg,
      });
    }
    throw new DomainError('OUT_OF_TOLERANCE', 'The weight is outside the tolerance', {
      seq,
      weightMg: reading.weightMg,
      minMg: evaluation.minMg,
      maxMg: evaluation.maxMg,
      zone: evaluation.zone,
    });
  }

  /** Saves, turning a concurrent change of the component into 409 ALREADY_CONFIRMED. */
  private async saveOrConflict(
    session: StoredSession,
    seq: number,
    components: readonly SessionComponent[],
    events: readonly SessionEvent[],
    at: Date,
    record?: WeighingRecordDraft,
  ): Promise<StoredSession> {
    try {
      return await this.sessions.save(session, components, events, at, record);
    } catch (error) {
      if (error instanceof ComponentChangedError)
        throw await this.alreadyConfirmed(session.sessionId, seq);
      throw error;
    }
  }

  /** "Is this a batch id?" (story 005 edge case): the session's own, plus the station queue. */
  private async knownBatchIds(session: StoredSession, code: string): Promise<Set<string>> {
    const ids = new Set([session.batchId]);
    if (ids.has(code)) return ids;
    try {
      for (const b of (await this.batches.getQueue()).items) ids.add(b.batchId);
    } catch {
      // OrgaTEX down: only the session's own batch id is recognised (design decision 6).
    }
    return ids;
  }

  /** A device call; anything but a DomainError counts as the scale being unavailable (503). */
  private async device<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw new DomainError('SCALE_UNAVAILABLE', 'Scale unavailable', {});
    }
  }

  private async view(session: StoredSession) {
    const operator = (await this.operators.findById(session.operatorId))!; // FK
    const scales = await this.scales.describe().catch(() => new Map());
    return { view: toSessionView(session, operator, scales, false), operator };
  }

  private now(): Date {
    return new Date(this.clock.now());
  }
}

function readingView(reading: WeightReading): ReadingView {
  return { weightMg: reading.weightMg, stable: reading.isStable, at: reading.timestamp };
}

function verificationView(v: SessionComponent['verification']): VerificationView {
  return { state: v.state, scannedCode: v.scannedCode, at: v.at?.toISOString() ?? null };
}

function recordView(
  record: WeighingRecordDraft,
  operator: { operatorId: string; name: string; shift: string },
): RecordView {
  const { operatorId, confirmedAt, ...rest } = record;
  return {
    ...rest,
    operator: { operatorId, name: operator.name, shift: operator.shift },
    confirmedAt: confirmedAt.toISOString(),
  };
}
