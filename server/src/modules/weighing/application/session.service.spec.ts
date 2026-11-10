import { Logger } from '@nestjs/common';
import type { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import type {
  SelectionResult,
  StationBatchService,
} from '../../batches/application/station-batch.service';
import type { ScaleInfo } from '../domain/scale-selection';
import type { OperatorRepository } from '../infrastructure/operator.repository';
import {
  OpenSessionExistsError,
  type SessionRepository,
  type StoredSession,
} from '../infrastructure/session.repository';
import type { ScaleCatalog } from './scale-catalog';
import { SessionService } from './session.service';

const SCALES: ScaleInfo[] = [
  { scaleId: 'scale-3kg', class: 'precision', capacityMg: 3_000_000 },
  { scaleId: 'scale-32kg', class: 'floor', capacityMg: 32_000_000 },
];
const OPERATOR = { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A', isDefault: true };

const selection = (targetMg = 94_000): SelectionResult =>
  ({
    batch: { batchId: 'B-1', orderNo: 'SO-1', machine: 'M-1', shade: 'Teal' },
    isResume: false,
    recipe: {
      batchId: 'B-1',
      shade: 'Teal',
      componentCount: 1,
      items: [
        {
          seq: 1,
          dyestuffCode: 'D-1',
          name: 'Dye',
          colour: '#000',
          targetMg,
          toleranceMg: 500,
          uom: 'g',
          lotNo: 'L-1',
          containerId: 'C-1',
          tareMg: 214_000,
          flags: [],
        },
      ],
    },
  }) as unknown as SelectionResult;

const stored = (status: StoredSession['status'] = 'ACTIVE'): StoredSession => ({
  sessionId: 'S-1',
  batchId: 'B-1',
  operatorId: 'OP-01',
  status,
  batch: { orderNo: 'SO-1', machine: 'M-1', shade: 'Teal' },
  startedAt: new Date('2026-11-10T08:00:00Z'),
  completedAt: null,
  components: [
    {
      seq: 1,
      dyestuffCode: 'D-1',
      name: 'Dye',
      uom: 'g',
      lotNo: 'L-1',
      containerId: 'C-1',
      tareMg: 214_000,
      targetMg: 94_000,
      toleranceMg: 500,
      scaleId: 'scale-3kg',
      state: 'ACTIVE',
    },
  ],
});

describe('SessionService (mocked ports)', () => {
  let sessions: jest.Mocked<
    Pick<SessionRepository, 'findById' | 'findLatestByBatch' | 'create' | 'saveResume'>
  >;
  let batches: { select: jest.Mock };
  let service: SessionService;

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    sessions = {
      findById: jest.fn(),
      findLatestByBatch: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(() => Promise.resolve(stored())),
      saveResume: jest.fn().mockImplementation((s: StoredSession) => Promise.resolve(s)),
    };
    batches = { select: jest.fn().mockResolvedValue(selection()) };
    const operators = {
      findById: jest.fn((id: string) => Promise.resolve(id === 'OP-01' ? OPERATOR : null)),
      list: jest.fn().mockResolvedValue([OPERATOR]),
    };
    const scales = {
      list: jest.fn().mockResolvedValue(SCALES),
      describe: jest.fn().mockResolvedValue(new Map()),
    };
    service = new SessionService(
      sessions as unknown as SessionRepository,
      operators as unknown as OperatorRepository,
      batches as unknown as StationBatchService,
      scales as unknown as ScaleCatalog,
      { scaleThresholdMg: 2_000_000 } as AppConfig,
      { now: () => Date.parse('2026-11-10T08:00:00Z') },
    );
  });

  it('lists the operators', async () => {
    await expect(service.listOperators()).resolves.toEqual([OPERATOR]);
  });

  it('creates a session with a scale chosen per line and a SESSION_STARTED event', async () => {
    const result = await service.start('B-1', 'OP-01');
    expect(result.created).toBe(true);
    const [created, event] = sessions.create.mock.calls[0];
    expect(created.components).toEqual([
      expect.objectContaining({ seq: 1, scaleId: 'scale-3kg', state: 'ACTIVE' }),
    ]);
    expect(event).toEqual({
      type: 'SESSION_STARTED',
      operatorId: 'OP-01',
      payload: { activeSeq: 1 },
    });
    // Unknown scale labels fall back to the id (the label map is empty in this test).
    expect(result.view.components[0].scale).toEqual({
      scaleId: 'scale-3kg',
      label: 'scale-3kg',
      uom: 'g',
    });
  });

  it('a target no scale can take → NO_SUITABLE_SCALE before anything is written', async () => {
    batches.select.mockResolvedValue(selection(40_000_000));
    await expect(service.start('B-1', 'OP-01')).rejects.toMatchObject({
      code: 'NO_SUITABLE_SCALE',
    });
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('losing the race to another start of the same batch resumes the winner (ADR-002)', async () => {
    sessions.create.mockRejectedValue(new OpenSessionExistsError('B-1'));
    sessions.findLatestByBatch.mockResolvedValueOnce(null).mockResolvedValueOnce(stored());
    const result = await service.start('B-1', 'OP-01');
    expect(result).toMatchObject({ created: false, view: { sessionId: 'S-1', isResume: true } });
    expect(sessions.saveResume).toHaveBeenCalled();
  });

  it('rethrows when the race winner cannot be found, and any other storage error', async () => {
    sessions.create.mockRejectedValue(new OpenSessionExistsError('B-1'));
    await expect(service.start('B-1', 'OP-01')).rejects.toBeInstanceOf(OpenSessionExistsError);
    sessions.create.mockRejectedValue(new Error('disk full'));
    await expect(service.start('B-1', 'OP-01')).rejects.toThrow('disk full');
  });

  it('refuses before selecting: unknown operator, COMPLETE session', async () => {
    await expect(service.start('B-1', 'OP-99')).rejects.toMatchObject({
      code: 'OPERATOR_NOT_FOUND',
    });
    sessions.findLatestByBatch.mockResolvedValue(stored('COMPLETE'));
    await expect(service.start('B-1', 'OP-01')).rejects.toMatchObject({
      code: 'BATCH_ALREADY_WEIGHED',
      details: { batchId: 'B-1', sessionId: 'S-1' },
    });
    expect(batches.select).not.toHaveBeenCalled();
  });

  it('a selection refused by OrgaTEX writes nothing', async () => {
    batches.select.mockRejectedValue(new DomainError('BATCH_NOT_RELEASED', 'no'));
    await expect(service.start('B-1', 'OP-01')).rejects.toMatchObject({
      code: 'BATCH_NOT_RELEASED',
    });
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('get: the session view, or SESSION_NOT_FOUND', async () => {
    sessions.findById.mockResolvedValueOnce(stored());
    await expect(service.get('S-1')).resolves.toMatchObject({ sessionId: 'S-1', isResume: false });
    sessions.findById.mockResolvedValueOnce(null);
    await expect(service.get('S-2')).rejects.toMatchObject({ code: 'SESSION_NOT_FOUND' });
  });
});
