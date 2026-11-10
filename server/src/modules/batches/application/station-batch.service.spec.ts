import type { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import type {
  OrgatexBatch,
  OrgatexBatchStatus,
  OrgatexGateway,
  OrgatexRecipe,
} from '../../orgatex-gateway/orgatex.gateway';
import type { ContainerRepository } from '../infrastructure/container.repository';
import { StationBatchService } from './station-batch.service';

const batch = (status: OrgatexBatchStatus, batchId = 'B-24187'): OrgatexBatch => ({
  batchId,
  orderNo: 'SO-9931',
  machine: 'JET-04',
  fabric: '100% CTN knit · 480 kg',
  fabricWeightMg: 480000000,
  shade: 'Teal 4C',
  componentCount: 1,
  status,
  stationId: 'STN-01',
  releasedAt: null,
});

const recipe: OrgatexRecipe = {
  batchId: 'B-24187',
  shade: 'Teal 4C',
  items: [
    {
      seq: 1,
      dyestuffCode: 'DYE-4471',
      name: 'Remazol Yellow RGB',
      colour: '#d9a520',
      targetMg: 94000,
      toleranceMg: 500,
      uom: 'g',
      lotNo: '2026-0387',
    },
  ],
};

describe('StationBatchService (mocked OrgatexGateway)', () => {
  let calls: string[];
  let gateway: jest.Mocked<OrgatexGateway>;
  let service: StationBatchService;
  const now = Date.parse('2026-11-10T07:15:00.000Z');

  beforeEach(() => {
    calls = [];
    const track =
      <T>(name: string, value: () => Promise<T>) =>
      (_id: string) => {
        calls.push(name);
        return value();
      };
    gateway = {
      listBatches: jest.fn(track('listBatches', () => Promise.resolve([batch('RELEASED')]))),
      getBatch: jest.fn(track('getBatch', () => Promise.resolve(batch('RELEASED')))),
      getRecipe: jest.fn(track('getRecipe', () => Promise.resolve(recipe))),
      setBatchWeighing: jest.fn(
        track('setBatchWeighing', () => Promise.resolve(batch('WEIGHING'))),
      ),
      postConsumption: jest.fn(),
    };
    const containers = {
      findAssignments: jest.fn(() =>
        Promise.resolve(new Map([[1, { containerId: 'C-12', tareMg: 214000 }]])),
      ),
      listContainers: jest.fn(() =>
        Promise.resolve([
          { containerId: 'C-12', tareMg: 214000, scaleClass: 'precision' as const },
        ]),
      ),
    } as unknown as ContainerRepository;
    service = new StationBatchService(gateway, containers, { stationId: 'STN-01' } as AppConfig, {
      now: () => now,
    });
  });

  describe('queue (story 001)', () => {
    it('reads the configured station, maps the flags and stamps receivedAt', async () => {
      const queue = await service.getQueue();
      expect(gateway.listBatches).toHaveBeenCalledWith('STN-01');
      expect(queue).toEqual({
        stationId: 'STN-01',
        receivedAt: '2026-11-10T07:15:00.000Z',
        items: [
          {
            batchId: 'B-24187',
            orderNo: 'SO-9931',
            machine: 'JET-04',
            fabric: '100% CTN knit · 480 kg',
            shade: 'Teal 4C',
            componentCount: 1,
            status: 'RELEASED',
            isSelectable: true,
            isResumable: false,
          },
        ],
      });
    });

    it('an empty queue is { items: [] } (edge case)', async () => {
      gateway.listBatches.mockResolvedValue([]);
      expect((await service.getQueue()).items).toEqual([]);
    });

    it('reads OrgaTEX on every request: nothing is cached', async () => {
      await service.getQueue();
      await service.getQueue();
      expect(gateway.listBatches).toHaveBeenCalledTimes(2);
    });

    it('passes ORGATEX_UNAVAILABLE through: no stale data (AC4)', async () => {
      gateway.listBatches.mockRejectedValue(new DomainError('ORGATEX_UNAVAILABLE', 'down'));
      await expect(service.getQueue()).rejects.toMatchObject({ code: 'ORGATEX_UNAVAILABLE' });
    });
  });

  describe('selection (story 002)', () => {
    it('RELEASED: reads the batch, then the recipe, then sets WEIGHING (plan decision 2)', async () => {
      const result = await service.select('B-24187');
      expect(calls).toEqual(['getBatch', 'getRecipe', 'setBatchWeighing']);
      expect(result.isResume).toBe(false);
      expect(result.batch).toMatchObject({ status: 'WEIGHING', isResumable: true });
      expect(result.recipe.items[0]).toMatchObject({ containerId: 'C-12', tareMg: 214000 });
    });

    it('WEIGHING: a resume, with no status change', async () => {
      gateway.getBatch.mockResolvedValue(batch('WEIGHING'));
      const result = await service.select('B-24187');
      expect(result.isResume).toBe(true);
      expect(result.batch.status).toBe('WEIGHING');
      expect(gateway.setBatchWeighing).not.toHaveBeenCalled();
    });

    it.each<OrgatexBatchStatus>(['QUEUED', 'WEIGHED', 'CANCELLED'])(
      '%s: 409 BATCH_NOT_RELEASED with the status; nothing else is called',
      async (status) => {
        gateway.getBatch.mockResolvedValue(batch(status, 'B-24190'));
        await expect(service.select('B-24190')).rejects.toMatchObject({
          code: 'BATCH_NOT_RELEASED',
          message: 'Batch not released',
          details: { batchId: 'B-24190', status },
        });
        expect(gateway.getBatch).toHaveBeenCalledWith('B-24190');
        expect(gateway.getRecipe).not.toHaveBeenCalled();
        expect(gateway.setBatchWeighing).not.toHaveBeenCalled();
      },
    );

    it('a recipe that cannot be read stops before the status change', async () => {
      gateway.getRecipe.mockRejectedValue(new DomainError('ORGATEX_UNAVAILABLE', 'down'));
      await expect(service.select('B-24187')).rejects.toMatchObject({
        code: 'ORGATEX_UNAVAILABLE',
      });
      expect(gateway.setBatchWeighing).not.toHaveBeenCalled();
    });

    it('passes BATCH_NOT_FOUND through (mis-scan)', async () => {
      gateway.getBatch.mockRejectedValue(new DomainError('BATCH_NOT_FOUND', 'no'));
      await expect(service.select('B-99999')).rejects.toMatchObject({ code: 'BATCH_NOT_FOUND' });
    });

    it('a batch weighed elsewhere in the meantime is also BATCH_NOT_RELEASED', async () => {
      gateway.setBatchWeighing.mockRejectedValue(
        new DomainError('BATCH_ALREADY_WEIGHED', 'weighed'),
      );
      await expect(service.select('B-24187')).rejects.toMatchObject({
        code: 'BATCH_NOT_RELEASED',
        details: { batchId: 'B-24187', status: 'WEIGHED' },
      });
    });

    it('other errors from the status change pass through', async () => {
      gateway.setBatchWeighing.mockRejectedValue(new DomainError('BATCH_NOT_RELEASED', 'x'));
      await expect(service.select('B-24187')).rejects.toMatchObject({
        code: 'BATCH_NOT_RELEASED',
      });
      gateway.setBatchWeighing.mockRejectedValue(new Error('boom'));
      await expect(service.select('B-24187')).rejects.toThrow('boom');
    });
  });

  describe('recipe and containers (story 003)', () => {
    it('merges the recipe with the containers and counts the lines', async () => {
      await expect(service.getRecipe('B-24187')).resolves.toEqual({
        batchId: 'B-24187',
        shade: 'Teal 4C',
        componentCount: 1,
        items: [{ ...recipe.items[0], containerId: 'C-12', tareMg: 214000, flags: [] }],
      });
    });

    it('lists the container master', async () => {
      await expect(service.listContainers()).resolves.toEqual([
        { containerId: 'C-12', tareMg: 214000, scaleClass: 'precision' },
      ]);
    });
  });
});
