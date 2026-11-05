import { DomainError } from '../../../shared/errors/domain-error';
import type { BatchRow, OrgatexRepository } from '../infrastructure/orgatex.repository';
import { DummyOrgatexService } from './dummy-orgatex.service';

const row: BatchRow = {
  batchId: 'B-1',
  orderNo: 'SO-1',
  machine: 'JET-01',
  fabric: 'Fabric',
  fabricWeightMg: 1000,
  shade: 'Shade',
  status: 'RELEASED',
  stationId: 'STN-01',
  releasedAt: new Date('2026-11-05T06:12:00.000Z'),
  componentCount: 0,
};

function serviceWith(repo: Partial<OrgatexRepository>): DummyOrgatexService {
  return new DummyOrgatexService(repo as OrgatexRepository);
}

describe('DummyOrgatexService', () => {
  it('serialises releasedAt as ISO-8601 UTC, or null', async () => {
    const service = serviceWith({
      findBatchesByStation: () =>
        Promise.resolve([row, { ...row, batchId: 'B-2', releasedAt: null }]),
    });
    const { items } = await service.listBatches('STN-01');
    expect(items.map((b) => b.releasedAt)).toEqual(['2026-11-05T06:12:00.000Z', null]);
  });

  it('returns { items: [] } for a batch with zero components', async () => {
    const service = serviceWith({
      findBatch: () => Promise.resolve(row),
      findRecipe: () => Promise.resolve([]),
    });
    await expect(service.getRecipe('B-1')).resolves.toEqual({
      batchId: 'B-1',
      shade: 'Shade',
      items: [],
    });
  });

  it.each(['getBatch', 'getRecipe'] as const)(
    '%s throws BATCH_NOT_FOUND for an unknown id',
    async (method) => {
      const service = serviceWith({ findBatch: () => Promise.resolve(null) });
      const error: unknown = await service[method]('B-X').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(DomainError);
      expect(error).toMatchObject({ code: 'BATCH_NOT_FOUND', details: { batchId: 'B-X' } });
    },
  );
});
