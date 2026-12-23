import { Logger } from '@nestjs/common';
import type { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import type { StationBatchService } from '../../batches/application/station-batch.service';
import type { ScaleGateway } from '../../scale-gateway/scale.gateway';
import { UNVERIFIED, type SessionComponent } from '../domain/weighing-session';
import type { OperatorRepository } from '../infrastructure/operator.repository';
import {
  ComponentChangedError,
  type SessionRepository,
  type StoredSession,
} from '../infrastructure/session.repository';
import type { SupervisorRepository } from '../infrastructure/supervisor.repository';
import type { WeighingRecordRepository } from '../infrastructure/weighing-record.repository';
import { ActivationTare } from './activation-tare';
import type { CompletionService } from './completion.service';
import { ComponentCommandsService } from './component-commands.service';
import type { ScaleCatalog } from './scale-catalog';

const NOW = Date.parse('2026-11-11T10:00:00.000Z');
const OPERATOR = { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A', isDefault: true };

const yellow = (over: Partial<SessionComponent> = {}): SessionComponent => ({
  seq: 3,
  dyestuffCode: 'DYE-4471',
  name: 'Remazol Yellow RGB',
  uom: 'g',
  lotNo: '2026-0387',
  containerId: 'C-12',
  tareMg: 214_000,
  targetMg: 94_000,
  toleranceMg: 500,
  colour: '#d9a520',
  scaleId: 'scale-3kg',
  state: 'ACTIVE',
  verification: UNVERIFIED,
  actualMg: null,
  confirmedAt: null,
  result: null,
  overshootStartedAt: null,
  overrideRequest: null,
  ...over,
});

const stored = (component = yellow(), next = true): StoredSession => ({
  sessionId: 'S-1',
  batchId: 'B-24187',
  operatorId: 'OP-01',
  status: 'ACTIVE',
  batch: { orderNo: 'SO', machine: 'M', shade: 'S' },
  startedAt: new Date(NOW),
  completedAt: null,
  writeBack: null,
  components: next
    ? [component, { ...yellow({ seq: 4, scaleId: 'scale-32kg', state: 'PENDING' }) }]
    : [component],
});

const reading = (weightMg: number) => ({
  scaleId: 'scale-3kg',
  weightMg,
  isStable: true,
  isOverCapacity: false,
  timestamp: '2026-11-11T10:00:00.000Z',
});

describe('ComponentCommandsService (mocked ports)', () => {
  let sessions: { findById: jest.Mock; save: jest.Mock };
  let records: { findBySessionAndSeq: jest.Mock };
  let batches: { getQueue: jest.Mock };
  let gateway: { readWeight: jest.Mock; tare: jest.Mock };
  let config: { requireDyestuffScan: boolean };
  let supervisors: { findWithHash: jest.Mock };
  let pins: { hash: jest.Mock; verify: jest.Mock };
  let completion: { prepare: jest.Mock; afterCommit: jest.Mock };
  let service: ComponentCommandsService;

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    sessions = {
      findById: jest.fn().mockResolvedValue(stored()),
      save: jest.fn((s: StoredSession, components: SessionComponent[]) =>
        Promise.resolve({ ...s, components }),
      ),
    };
    records = { findBySessionAndSeq: jest.fn().mockResolvedValue({ recordId: 'R-9' }) };
    batches = { getQueue: jest.fn().mockResolvedValue({ items: [{ batchId: 'B-24188' }] }) };
    gateway = {
      readWeight: jest.fn().mockResolvedValue(reading(94_000)),
      tare: jest.fn().mockResolvedValue(reading(0)),
    };
    config = { requireDyestuffScan: false };
    supervisors = {
      findWithHash: jest.fn((id: string) =>
        Promise.resolve(
          id === 'SUP-01'
            ? { supervisorId: 'SUP-01', name: 'Training Supervisor', pinHash: 'H' }
            : null,
        ),
      ),
    };
    completion = {
      prepare: jest.fn().mockResolvedValue({
        change: { completedAt: new Date(NOW), writeBack: { status: 'PENDING' } },
        event: { type: 'SESSION_COMPLETED', operatorId: 'OP-01', payload: {} },
      }),
      afterCommit: jest
        .fn()
        .mockResolvedValue({ sessionId: 'S-1', writeBack: { status: 'CONFIRMED' } }),
    };
    pins = {
      hash: jest.fn().mockResolvedValue('DUMMY'),
      verify: jest.fn((pin: string, hash: string) =>
        Promise.resolve(hash === 'H' && pin === '2468'),
      ),
    };
    const scales = {
      describe: jest
        .fn()
        .mockResolvedValue(
          new Map([
            ['scale-3kg', { scaleId: 'scale-3kg', label: '3 kg', uom: 'g', capacityMg: 3_000_000 }],
          ]),
        ),
    };
    service = new ComponentCommandsService(
      sessions as unknown as SessionRepository,
      records as unknown as WeighingRecordRepository,
      { findById: jest.fn().mockResolvedValue(OPERATOR) } as unknown as OperatorRepository,
      batches as unknown as StationBatchService,
      scales as unknown as ScaleCatalog,
      new ActivationTare(gateway as unknown as ScaleGateway),
      config as AppConfig,
      supervisors as unknown as SupervisorRepository,
      completion as unknown as CompletionService,
      pins,
      gateway as unknown as ScaleGateway,
      { now: () => NOW },
    );
  });

  describe('confirm', () => {
    it('a line with no container → 409 CONTAINER_MISSING before the scale is read', async () => {
      sessions.findById.mockResolvedValue(stored(yellow({ containerId: null, tareMg: null })));
      await expect(service.confirm('S-1', 3)).rejects.toMatchObject({
        code: 'CONTAINER_MISSING',
        details: { seq: 3 },
      });
      expect(gateway.readWeight).not.toHaveBeenCalled();
    });

    it('requireDyestuffScan and UNVERIFIED → 409 IDENTITY_NOT_VERIFIED, even with the scale offline', async () => {
      config.requireDyestuffScan = true;
      gateway.readWeight.mockRejectedValue(new DomainError('SCALE_UNAVAILABLE', 'down'));
      await expect(service.confirm('S-1', 3)).rejects.toMatchObject({
        code: 'IDENTITY_NOT_VERIFIED',
        details: { seq: 3, expectedCode: 'DYE-4471', verification: 'UNVERIFIED' },
      });
    });

    it('requireDyestuffScan and VERIFIED → confirmed', async () => {
      config.requireDyestuffScan = true;
      const verified = { state: 'VERIFIED' as const, scannedCode: 'DYE-4471', at: new Date(NOW) };
      sessions.findById.mockResolvedValue(stored(yellow({ verification: verified })));
      await expect(service.confirm('S-1', 3)).resolves.toMatchObject({ record: { seq: 3 } });
    });

    it('an unexpected scale failure counts as 503 SCALE_UNAVAILABLE; nothing is saved', async () => {
      gateway.readWeight.mockRejectedValue(new Error('socket hang up'));
      await expect(service.confirm('S-1', 3)).rejects.toMatchObject({ code: 'SCALE_UNAVAILABLE' });
      expect(sessions.save).not.toHaveBeenCalled();
    });

    it('a scale missing from the catalog → SCALE_NOT_FOUND; nothing is saved', async () => {
      sessions.findById.mockResolvedValue(stored(yellow({ scaleId: 'scale-9' })));
      await expect(service.confirm('S-1', 3)).rejects.toMatchObject({
        code: 'SCALE_NOT_FOUND',
        details: { scaleId: 'scale-9' },
      });
      expect(sessions.save).not.toHaveBeenCalled();
    });

    it('saves record, states and event together; then tares the next scale', async () => {
      const result = await service.confirm('S-1', 3);
      const [, components, events, at, record] = sessions.save.mock.calls[0] as unknown[];
      expect((components as SessionComponent[]).map((c) => c.state)).toEqual([
        'CONFIRMED',
        'ACTIVE',
      ]);
      expect((events as { type: string }[]).map((e) => e.type)).toEqual(['COMPONENT_CONFIRMED']);
      expect(at).toEqual(new Date(NOW));
      expect(record).toMatchObject({ seq: 3, actualMg: 94_000, operatorId: 'OP-01' });
      expect(gateway.tare).toHaveBeenCalledWith('scale-32kg');
      expect(result.nextTare).toEqual({ seq: 4, scaleId: 'scale-32kg', ok: true });
      expect(result.record).toMatchObject({
        operator: { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A' },
        confirmedAt: '2026-11-11T10:00:00.000Z',
      });
    });

    it('a failed post-commit tare does not undo the confirmation: nextTare.ok false', async () => {
      gateway.tare.mockRejectedValue(new Error('boom'));
      const result = await service.confirm('S-1', 3);
      expect(result.nextTare).toEqual({
        seq: 4,
        scaleId: 'scale-32kg',
        ok: false,
        errorCode: 'SCALE_UNAVAILABLE',
      });
      expect(result.record.seq).toBe(3);
    });

    it('the last component: no next tare, activeSeq null', async () => {
      sessions.findById.mockResolvedValue(stored(yellow(), false));
      sessions.findById.mockResolvedValueOnce(stored(yellow(), false)).mockResolvedValueOnce(null);
      const result = await service.confirm('S-1', 3);
      expect(result.nextTare).toBeNull();
      expect(result.session.activeSeq).toBeNull();
      // Bolt 014: the last confirmation completes the batch, then the write-back runs.
      expect(completion.prepare).toHaveBeenCalledTimes(1);
      expect(completion.afterCommit).toHaveBeenCalledTimes(1);
      expect(result.completion).toMatchObject({ writeBack: { status: 'CONFIRMED' } });
      expect(gateway.tare).not.toHaveBeenCalled();
    });

    it('a concurrent change at save → 409 ALREADY_CONFIRMED with the winner’s record id', async () => {
      sessions.save.mockRejectedValue(new ComponentChangedError('S-1', 3));
      await expect(service.confirm('S-1', 3)).rejects.toMatchObject({
        code: 'ALREADY_CONFIRMED',
        details: { seq: 3, recordId: 'R-9' },
      });
    });

    it('any other save failure passes through', async () => {
      sessions.save.mockRejectedValue(new Error('db down'));
      await expect(service.confirm('S-1', 3)).rejects.toThrow('db down');
    });

    it('a confirmed seq without a stored record reports recordId null', async () => {
      sessions.findById.mockResolvedValue(stored(yellow({ state: 'CONFIRMED' })));
      records.findBySessionAndSeq.mockResolvedValue(null);
      await expect(service.confirm('S-1', 3)).rejects.toMatchObject({
        code: 'ALREADY_CONFIRMED',
        details: { recordId: null },
      });
    });
  });

  describe('verify', () => {
    it('OrgaTEX down: the queue is not read, but the scan is still judged', async () => {
      batches.getQueue.mockRejectedValue(new DomainError('ORGATEX_UNAVAILABLE', 'down'));
      await expect(service.verify('S-1', 3, 'DYE-4471')).resolves.toMatchObject({
        outcome: 'VERIFIED',
      });
      await expect(service.verify('S-1', 3, 'B-24188')).resolves.toMatchObject({
        outcome: 'MISMATCH', // not recognised as a batch id while the queue is unreadable
      });
    });

    it('another batch in the queue is not a dyestuff code; own batch id needs no queue read', async () => {
      await expect(service.verify('S-1', 3, 'B-24188')).resolves.toMatchObject({
        outcome: 'NOT_A_DYESTUFF_CODE',
      });
      batches.getQueue.mockClear();
      await expect(service.verify('S-1', 3, 'B-24187')).resolves.toMatchObject({
        outcome: 'NOT_A_DYESTUFF_CODE',
      });
      expect(batches.getQueue).not.toHaveBeenCalled();
      expect(sessions.save).not.toHaveBeenCalled();
    });

    it('stores the verification with the scan time', async () => {
      const result = await service.verify('S-1', 3, 'DYE-4471');
      expect(result.verification).toEqual({
        state: 'VERIFIED',
        scannedCode: 'DYE-4471',
        at: '2026-11-11T10:00:00.000Z',
      });
    });
  });

  describe('override (bolt 012)', () => {
    const atWeight = (weightMg: number) =>
      gateway.readWeight.mockResolvedValue({ ...reading(weightMg) });

    it('an all-space reason is refused by the service itself, before any device call', async () => {
      await expect(service.override('S-1', 3, 'SUP-01', '2468', '   ')).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
      expect(gateway.readWeight).not.toHaveBeenCalled();
    });

    it('an unknown supervisor is verified against one cached dummy hash, then refused like a wrong PIN', async () => {
      atWeight(96_400);
      await expect(service.override('S-1', 3, 'SUP-X', '2468', 'r')).rejects.toMatchObject({
        code: 'INVALID_SUPERVISOR_PIN',
      });
      await expect(service.override('S-1', 3, 'SUP-X', '2468', 'r')).rejects.toMatchObject({
        code: 'INVALID_SUPERVISOR_PIN',
      });
      expect(pins.hash).toHaveBeenCalledTimes(1);
      expect(pins.verify).toHaveBeenCalledWith('2468', 'DUMMY');
      const [, , events] = sessions.save.mock.calls[0] as [
        unknown,
        unknown,
        { type: string; payload: object }[],
      ];
      expect(events).toEqual([
        {
          type: 'OVERRIDE_REFUSED',
          operatorId: 'OP-01',
          payload: { seq: 3, supervisorId: 'SUP-X', weightMg: 96_400 },
        },
      ]);
    });

    it('success: OVERRIDE then COMPONENT_CONFIRMED, the record carries supervisor and trimmed reason', async () => {
      atWeight(93_400);
      const result = await service.override('S-1', 3, 'SUP-01', '2468', '  Last of the lot ');
      const [, , events, , record] = sessions.save.mock.calls[0] as [
        unknown,
        unknown,
        { type: string }[],
        unknown,
        { result: string; supervisorId: string; overrideReason: string },
      ];
      expect(events.map((e) => e.type)).toEqual(['OVERRIDE', 'COMPONENT_CONFIRMED']);
      expect(record).toMatchObject({
        result: 'OVERRIDDEN',
        supervisorId: 'SUP-01',
        overrideReason: 'Last of the lot',
      });
      expect(result.record.supervisor).toEqual({
        supervisorId: 'SUP-01',
        name: 'Training Supervisor',
      });
    });

    it('request and cancel: in band → 409; cancel without a request writes nothing', async () => {
      atWeight(94_000);
      await expect(service.requestOverride('S-1', 3)).rejects.toMatchObject({
        code: 'OVERRIDE_NOT_APPLICABLE',
      });
      await expect(service.cancelOverride('S-1', 3)).resolves.toEqual({
        seq: 3,
        overrideRequest: null,
      });
      expect(sessions.save).not.toHaveBeenCalled();
    });
  });

  describe('retare and quit', () => {
    it('re-tare: an unavailable scale → 503 and nothing is saved', async () => {
      gateway.tare.mockRejectedValue(new DomainError('SCALE_UNAVAILABLE', 'down'));
      await expect(service.retare('S-1', 3)).rejects.toMatchObject({ code: 'SCALE_UNAVAILABLE' });
      expect(sessions.save).not.toHaveBeenCalled();
    });

    it('quit: the scale offline → discardedMg null, and the quit still happens', async () => {
      gateway.readWeight.mockRejectedValue(new Error('down'));
      const result = await service.quit('S-1', 3);
      expect(result.discardedMg).toBeNull();
      expect(sessions.save).toHaveBeenCalledTimes(1);
    });

    it('unknown session → 404 SESSION_NOT_FOUND', async () => {
      sessions.findById.mockResolvedValue(null);
      await expect(service.quit('S-X', 3)).rejects.toMatchObject({ code: 'SESSION_NOT_FOUND' });
    });
  });
});
