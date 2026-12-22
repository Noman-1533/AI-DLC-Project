import { Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error';
import type { AppConfig } from '../../../shared/config/app-config';
import type { ScaleGateway } from '../../scale-gateway/scale.gateway';
import type { SessionRepository, StoredSession } from '../infrastructure/session.repository';
import { ScaleCatalog } from './scale-catalog';
import { LiveEvaluationService } from './live-evaluation.service';

const session = (containerId: string | null = 'C-12'): StoredSession => ({
  sessionId: 'S-1',
  batchId: 'B-1',
  operatorId: 'OP-01',
  status: 'ACTIVE',
  batch: { orderNo: 'SO', machine: 'M', shade: 'S' },
  startedAt: new Date(),
  completedAt: null,
  components: [
    {
      seq: 3,
      dyestuffCode: 'DYE-4471',
      name: 'Yellow',
      uom: 'g',
      lotNo: 'L',
      containerId,
      tareMg: containerId ? 214_000 : null,
      targetMg: 94_000,
      toleranceMg: 500,
      scaleId: 'scale-3kg',
      state: 'ACTIVE',
      verification: { state: 'UNVERIFIED', scannedCode: null, at: null },
      actualMg: null,
      confirmedAt: null,
      colour: null,
    },
  ],
});

describe('LiveEvaluationService and ScaleCatalog (mocked scale gateway)', () => {
  let gateway: { listScales: jest.Mock; readWeight: jest.Mock };
  let repo: { findById: jest.Mock };
  let catalog: ScaleCatalog;
  let service: LiveEvaluationService;

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    gateway = {
      listScales: jest
        .fn()
        .mockResolvedValue([
          { scaleId: 'scale-3kg', class: 'precision', capacityMg: 3_000_000, resolutionMg: 100 },
        ]),
      readWeight: jest.fn().mockResolvedValue({
        scaleId: 'scale-3kg',
        weightMg: 94_000,
        isStable: true,
        isOverCapacity: false,
        timestamp: '2026-11-10T08:00:00.000Z',
      }),
    };
    repo = { findById: jest.fn().mockResolvedValue(session()) };
    catalog = new ScaleCatalog(gateway as unknown as ScaleGateway);
    service = new LiveEvaluationService(
      repo as unknown as SessionRepository,
      catalog,
      { requireDyestuffScan: false } as AppConfig,
      gateway as unknown as ScaleGateway,
    );
  });

  it('keeps the scale list after the first success: one reading call per poll after that', async () => {
    await service.live('S-1');
    await service.live('S-1');
    expect(gateway.listScales).toHaveBeenCalledTimes(1);
    expect(gateway.readWeight).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failed scale list: the next poll asks again', async () => {
    gateway.listScales.mockRejectedValueOnce(new DomainError('SCALE_UNAVAILABLE', 'down'));
    const first = await service.live('S-1');
    expect(first.scale).toMatchObject({
      online: false,
      errorCode: 'SCALE_UNAVAILABLE',
      label: null,
    });
    expect(first.evaluation?.blockedBy).toBe('SCALE_OFFLINE');
    const second = await service.live('S-1');
    expect(second.scale).toMatchObject({ online: true, label: '3 kg precision' });
    expect(gateway.listScales).toHaveBeenCalledTimes(2);
  });

  it('a scale the gateway does not list → offline, SCALE_NOT_FOUND', async () => {
    gateway.listScales.mockResolvedValue([]);
    expect((await service.live('S-1')).scale).toMatchObject({
      online: false,
      errorCode: 'SCALE_NOT_FOUND',
    });
  });

  it('an unexpected reading failure counts as SCALE_UNAVAILABLE', async () => {
    gateway.readWeight.mockRejectedValue(new Error('boom'));
    expect((await service.live('S-1')).scale?.errorCode).toBe('SCALE_UNAVAILABLE');
  });

  it('an active line with no container is blocked as CONTAINER_MISSING', async () => {
    repo.findById.mockResolvedValue(session(null));
    expect((await service.live('S-1')).evaluation).toMatchObject({
      zone: 'OK',
      canConfirm: false,
      blockedBy: 'CONTAINER_MISSING',
    });
  });

  it('every line confirmed, session still ACTIVE → activeSeq null and nothing read (bolt 010)', async () => {
    const done = session();
    done.components[0].state = 'CONFIRMED';
    repo.findById.mockResolvedValue(done);
    await expect(service.live('S-1')).resolves.toEqual({
      sessionId: 'S-1',
      activeSeq: null,
      verification: null,
      scale: null,
      reading: null,
      evaluation: null,
    });
    expect(gateway.readWeight).not.toHaveBeenCalled();
  });

  it('a COMPLETE session is not active → SESSION_NOT_ACTIVE', async () => {
    repo.findById.mockResolvedValue({ ...session(), status: 'COMPLETE' });
    await expect(service.live('S-1')).rejects.toMatchObject({
      code: 'SESSION_NOT_ACTIVE',
      details: { status: 'COMPLETE' },
    });
  });
});
