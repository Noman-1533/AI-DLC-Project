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
import { overrideDecision } from '../domain/override-policy';
import type { WeighingRecordDraft } from '../domain/weighing-record';
import {
  abandonComponent,
  confirmComponent,
  overrideComponent,
  withCleared,
  withOverrideRequest,
  withVerification,
  type SessionComponent,
  type SessionEvent,
  type VerificationState,
} from '../domain/weighing-session';
import { evaluate } from '../domain/weight-evaluation';
import { OperatorRepository } from '../infrastructure/operator.repository';
import {
  ComponentChangedError,
  SessionChangedError,
  SessionRepository,
  type CompletionChange,
  type StoredSession,
} from '../infrastructure/session.repository';
import { SupervisorRepository } from '../infrastructure/supervisor.repository';
import { WeighingRecordRepository } from '../infrastructure/weighing-record.repository';
import { PIN_HASHER, type PinHasher } from './pin-hasher';
import { ActivationTare, type TareOutcome } from './activation-tare';
import { CompletionService, type CompletionView } from './completion.service';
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

export interface RecordView extends Omit<
  WeighingRecordDraft,
  'operatorId' | 'confirmedAt' | 'supervisorId'
> {
  operator: { operatorId: string; name: string; shift: string };
  confirmedAt: string;
  /** Only for result OVERRIDDEN (bolt 012). */
  supervisor: { supervisorId: string; name: string } | null;
}

export interface OverrideRequestView {
  requestedAt: string;
  operatorId: string;
}

export interface OverrideRequestResult {
  seq: number;
  overrideRequest: OverrideRequestView | null;
  /** The reading the request was accepted on (omitted for a cancel). */
  weightMg?: number;
}

export interface ConfirmResult {
  record: RecordView;
  session: SessionView;
  /** The next component's tare (after the commit); null when the last component was confirmed. */
  nextTare: TareOutcome | null;
  /** Set when this confirmation completed the batch: summary and write-back outcome (ADR-006). */
  completion: CompletionView | null;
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
    private readonly supervisors: SupervisorRepository,
    private readonly completion: CompletionService,
    @Inject(PIN_HASHER) private readonly pins: PinHasher,
    @Inject(SCALE_GATEWAY) private readonly gateway: ScaleGateway,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** A hash no PIN matches in practice: unknown supervisors are verified against it (timing). */
  private dummyHash: Promise<string> | null = null;

  /** Story 004: tare the active component's scale again (F2). Allowed in every zone. */
  async retare(sessionId: string, seq: number): Promise<RetareResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    const reading = await this.device(() => this.gateway.tare(component.scaleId));
    await this.sessions.save(
      session,
      withCleared(session.components, seq), // a re-tare ends an overshoot episode and a request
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
    this.assertConfirmable(component);
    const { reading, capacityMg, evaluation } = await this.readAndEvaluate(component);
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
    const finishing = confirmation.next
      ? null
      : await this.completion.prepare(session, session.components.length, confirmation.record, at);
    const saved = await this.saveOrConflict(
      session,
      seq,
      confirmation.components,
      finishing ? [confirmation.event, finishing.event] : [confirmation.event],
      at,
      confirmation.record,
      finishing?.change,
    );
    this.logger.log(
      `Component confirmed: ${session.batchId} seq ${seq} record ${confirmation.record.recordId} ` +
        `${reading.weightMg} mg`,
    );

    const nextTare = confirmation.next ? await this.activationTare.tare(confirmation.next) : null;
    const finished = finishing ? await this.finish(saved) : null;
    const { view, operator } = await this.view(finished?.session ?? saved);
    const completion = finished?.completion ?? null;
    return {
      record: recordView(confirmation.record, operator, null),
      session: view,
      nextTare,
      completion,
    };
  }

  /**
   * After the completing commit: the first write-back attempt (ADR-006 point 2), then the session
   * as stored now, so the answer shows the write-back's state after that attempt.
   */
  private async finish(
    saved: StoredSession,
  ): Promise<{ completion: CompletionView; session: StoredSession }> {
    this.logger.log(`Batch completed: ${saved.batchId}`);
    const completion = await this.completion.afterCommit(saved);
    return { completion, session: (await this.sessions.findById(saved.sessionId)) ?? saved };
  }

  /**
   * Story 009 AC6: the operator asks for a supervisor; every screen then shows "OVERRIDE REQUESTED
   * — AWAITING SUPERVISOR". Only while an override would apply, on a fresh reading.
   */
  async requestOverride(sessionId: string, seq: number): Promise<OverrideRequestResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    this.assertConfirmable(component);
    const { reading, evaluation } = await this.readAndEvaluate(component);
    this.assertOverrideApplies(seq, reading, evaluation);
    const at = this.now();
    const request = { requestedAt: at, operatorId: session.operatorId };
    await this.saveOrConflict(
      session,
      seq,
      withOverrideRequest(session.components, seq, request),
      [
        {
          type: 'OVERRIDE_REQUESTED',
          operatorId: session.operatorId,
          payload: { seq, weightMg: reading.weightMg },
        },
      ],
      at,
    );
    this.logger.log(`Override requested: ${session.batchId} seq ${seq} ${reading.weightMg} mg`);
    return { seq, overrideRequest: requestView(request), weightMg: reading.weightMg };
  }

  /** The operator withdraws the request. Idempotent: no request → 200, nothing written. */
  async cancelOverride(sessionId: string, seq: number): Promise<OverrideRequestResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    if (component.overrideRequest === null) return { seq, overrideRequest: null };
    await this.saveOrConflict(
      session,
      seq,
      withOverrideRequest(session.components, seq, null),
      [{ type: 'OVERRIDE_CANCELLED', operatorId: session.operatorId, payload: { seq } }],
      this.now(),
    );
    this.logger.log(`Override request cancelled: ${session.batchId} seq ${seq}`);
    return { seq, overrideRequest: null };
  }

  /**
   * Story 009 (FR-21, D-08, ADR-005): a supervisor's PIN and a reason confirm an out-of-tolerance
   * weight as OVERRIDDEN. The PIN is only handed to the hasher: it is never logged, stored,
   * returned or put in an event or error.
   */
  async override(
    sessionId: string,
    seq: number,
    supervisorId: string,
    pin: string,
    reason: string,
  ): Promise<ConfirmResult> {
    const { session, component } = await this.loadActive(sessionId, seq);
    const why = reason.trim();
    if (why === '') {
      throw new DomainError('VALIDATION_FAILED', 'Request validation failed', {
        fields: [{ field: 'reason', constraints: ['reason must not be empty'] }],
      });
    }
    this.assertConfirmable(component);
    const { reading, evaluation } = await this.readAndEvaluate(component);
    this.assertOverrideApplies(seq, reading, evaluation);

    const supervisor = await this.supervisors.findWithHash(supervisorId);
    const pinOk = supervisor
      ? await this.pins.verify(pin, supervisor.pinHash)
      : (await this.pins.verify(pin, await this.dummy())) && false;
    if (!supervisor || !pinOk) {
      await this.sessions.save(
        session,
        session.components,
        [
          {
            type: 'OVERRIDE_REFUSED',
            operatorId: session.operatorId,
            payload: { seq, supervisorId, weightMg: reading.weightMg },
          },
        ],
        this.now(),
      );
      this.logger.warn(
        `Override refused: ${session.batchId} seq ${seq} supervisor ${supervisorId}`,
      );
      throw new DomainError('INVALID_SUPERVISOR_PIN', 'The supervisor PIN is not valid', { seq });
    }

    const at = this.now();
    const result = overrideComponent(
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
      { supervisorId: supervisor.supervisorId, reason: why },
      { surplusMg: evaluation.surplusMg },
    );
    const finishing = result.next
      ? null
      : await this.completion.prepare(session, session.components.length, result.record, at);
    const saved = await this.saveOrConflict(
      session,
      seq,
      result.components,
      finishing
        ? [result.overrideEvent, result.event, finishing.event]
        : [result.overrideEvent, result.event],
      at,
      result.record,
      finishing?.change,
    );
    this.logger.log(
      `Override approved: ${session.batchId} seq ${seq} record ${result.record.recordId} ` +
        `${reading.weightMg} mg by ${supervisor.supervisorId} (reason ${why.length} chars)`,
    );

    const nextTare = result.next ? await this.activationTare.tare(result.next) : null;
    const finished = finishing ? await this.finish(saved) : null;
    const { view, operator } = await this.view(finished?.session ?? saved);
    const completion = finished?.completion ?? null;
    return {
      record: recordView(result.record, operator, {
        supervisorId: supervisor.supervisorId,
        name: supervisor.name,
      }),
      session: view,
      nextTare,
      completion,
    };
  }

  /** Container and identity (bolt 010): an override never bypasses them (model decision 5). */
  private assertConfirmable(component: SessionComponent): void {
    const seq = component.seq;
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
  }

  /** T-05: the server reads the scale itself (503 if it can't) and evaluates the reading. */
  private async readAndEvaluate(component: SessionComponent) {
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
    return { reading, capacityMg, evaluation };
  }

  /** 422 out of range; 409 when the weight is within tolerance (story 009 AC1 and edge case). */
  private assertOverrideApplies(
    seq: number,
    reading: WeightReading,
    evaluation: ReturnType<typeof evaluate>,
  ): void {
    const decision = overrideDecision(evaluation);
    if (decision === 'OUT_OF_RANGE') {
      throw new DomainError('OUT_OF_RANGE', 'The reading is outside the scale range', {
        seq,
        weightMg: reading.weightMg,
      });
    }
    if (decision === 'NOT_APPLICABLE') {
      throw new DomainError('OVERRIDE_NOT_APPLICABLE', 'The weight is within tolerance', {
        seq,
        weightMg: reading.weightMg,
        minMg: evaluation.minMg,
        maxMg: evaluation.maxMg,
      });
    }
  }

  private dummy(): Promise<string> {
    this.dummyHash ??= this.pins.hash(randomUUID());
    return this.dummyHash;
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
    completion?: CompletionChange,
  ): Promise<StoredSession> {
    try {
      return await this.sessions.save(session, components, events, at, record, completion);
    } catch (error) {
      if (error instanceof ComponentChangedError || error instanceof SessionChangedError)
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
  supervisor: { supervisorId: string; name: string } | null,
): RecordView {
  const { operatorId, confirmedAt, supervisorId: _supervisorId, ...rest } = record;
  return {
    ...rest,
    operator: { operatorId, name: operator.name, shift: operator.shift },
    confirmedAt: confirmedAt.toISOString(),
    supervisor,
  };
}

function requestView(r: { requestedAt: Date; operatorId: string }): OverrideRequestView {
  return { requestedAt: r.requestedAt.toISOString(), operatorId: r.operatorId };
}
