import { Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error';
import type { OrgatexGateway } from '../../orgatex-gateway/orgatex.gateway';
import { newWriteBack } from '../domain/completion-policy';
import { UNVERIFIED, type SessionComponent } from '../domain/weighing-session';
import type { OperatorRepository } from '../infrastructure/operator.repository';
import type { SessionRepository, StoredSession } from '../infrastructure/session.repository';
import type { WeighingRecordRepository } from '../infrastructure/weighing-record.repository';
import { CompletionService } from './completion.service';

const NOW = Date.parse('2026-12-22T10:00:00.000Z');
const OPERATOR = { operatorId: 'OP-01', name: 'R. Karim', shift: 'Shift A', isDefault: true };

const component = (seq: number, state: SessionComponent['state']): SessionComponent => ({
  seq,
  dyestuffCode: `D-${seq}`,
  name: `C-${seq}`,
  uom: 'g',
  lotNo: 'L',
  containerId: 'C',
  tareMg: 1,
  targetMg: 1_000,
  toleranceMg: 10,
  colour: null,
  scaleId: 'scale-3kg',
  state,
  verification: UNVERIFIED,
  actualMg: state === 'CONFIRMED' ? 1_000 : null,
  confirmedAt: null,
  result: state === 'CONFIRMED' ? 'IN_TOLERANCE' : null,
  overshootStartedAt: null,
  overrideRequest: null,
});

const complete = (writeBack = newWriteBack('K-1')): StoredSession => ({
  sessionId: 'S-1',
  batchId: 'B-1',
  operatorId: 'OP-01',
  status: 'COMPLETE',
  batch: { orderNo: 'SO', machine: 'M', shade: 'S' },
  startedAt: new Date(NOW - 60_000),
  completedAt: new Date(NOW),
  writeBack,
  components: [component(1, 'CONFIRMED')],
});

describe('CompletionService (mocked ports)', () => {
  let sessions: {
    findById: jest.Mock;
    complete: jest.Mock;
    saveWriteBackAttempt: jest.Mock;
  };
  let gateway: { postConsumption: jest.Mock };
  let service: CompletionService;

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    sessions = {
      findById: jest.fn().mockResolvedValue(complete()),
      complete: jest.fn().mockResolvedValue(true),
      saveWriteBackAttempt: jest.fn().mockResolvedValue(true),
    };
    gateway = {
      postConsumption: jest.fn().mockResolvedValue({
        postingId: 'P-1',
        batchId: 'B-1',
        receivedAt: '2026-12-22T10:00:01.000Z',
      }),
    };
    service = new CompletionService(
      sessions as unknown as SessionRepository,
      { findBySession: jest.fn().mockResolvedValue([]) } as unknown as WeighingRecordRepository,
      { findById: jest.fn().mockResolvedValue(OPERATOR) } as unknown as OperatorRepository,
      gateway as unknown as OrgatexGateway,
      { now: () => NOW },
    );
  });

  it('an unexpected gateway error counts as ORGATEX_UNAVAILABLE and stays PENDING', async () => {
    gateway.postConsumption.mockRejectedValue(new Error('socket hang up'));
    const view = await service.retry('S-1');
    expect(view).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      lastErrorCode: 'ORGATEX_UNAVAILABLE',
    });
  });

  it('a business refusal keeps its own code (e.g. IDEMPOTENCY_CONFLICT) for diagnosis', async () => {
    gateway.postConsumption.mockRejectedValue(new DomainError('IDEMPOTENCY_CONFLICT', 'no'));
    expect((await service.retry('S-1')).lastErrorCode).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('a Retry that lost the race re-reads and returns the stored state', async () => {
    sessions.saveWriteBackAttempt.mockResolvedValue(false);
    const won = {
      ...newWriteBack('K-1'),
      status: 'CONFIRMED' as const,
      attempts: 1,
      postingId: 'P-1',
      confirmedAt: new Date(NOW),
    };
    sessions.findById.mockResolvedValueOnce(complete()).mockResolvedValueOnce(complete(won));
    expect(await service.retry('S-1')).toMatchObject({
      status: 'CONFIRMED',
      attempts: 1,
      postingId: 'P-1',
    });
  });

  it('an explicit complete that lost the race returns the winner’s completion, without an attempt', async () => {
    const active = { ...complete(), status: 'ACTIVE' as const, completedAt: null, writeBack: null };
    sessions.findById.mockResolvedValueOnce(active).mockResolvedValueOnce(complete());
    sessions.complete.mockResolvedValue(false);
    const view = await service.complete('S-1');
    expect(view.writeBack.status).toBe('PENDING');
    expect(gateway.postConsumption).not.toHaveBeenCalled();
  });

  it('unknown session → SESSION_NOT_FOUND', async () => {
    sessions.findById.mockResolvedValue(null);
    await expect(service.summary('S-X')).rejects.toMatchObject({ code: 'SESSION_NOT_FOUND' });
  });
});
