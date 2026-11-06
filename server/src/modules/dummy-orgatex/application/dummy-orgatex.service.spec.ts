import { DomainError } from '../../../shared/errors/domain-error';
import type { ConsumptionRequestDto } from '../dto/consumption.dto';
import {
  BatchNotPostableError,
  DuplicateIdempotencyKeyError,
  type BatchRow,
  type OrgatexRepository,
  type PostingRow,
} from '../infrastructure/orgatex.repository';
import { DummyOrgatexService, hashRequest } from './dummy-orgatex.service';
import { OrgatexFaultState } from './orgatex-fault.state';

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

const request: ConsumptionRequestDto = {
  sessionId: 'SES-1',
  operator: 'R. Karim',
  completedAt: '2026-11-05T07:40:00.000Z',
  lines: [
    {
      seq: 1,
      dyestuffCode: 'DYE-1',
      lotNo: 'L-1',
      targetMg: 1000,
      actualMg: 1001,
      uom: 'g',
      scaleId: 'scale-3kg',
      result: 'IN_TOLERANCE',
    },
  ],
};

const stored: PostingRow = {
  postingId: 'p-1',
  batchId: 'B-1',
  idempotencyKey: 'K-1',
  requestHash: hashRequest(request),
  sessionId: 'SES-1',
  operator: 'R. Karim',
  completedAt: new Date(request.completedAt),
  receivedAt: new Date('2026-11-05T07:40:01.000Z'),
  lines: request.lines,
};

const receipt = { postingId: 'p-1', batchId: 'B-1', receivedAt: '2026-11-05T07:40:01.000Z' };

function serviceWith(repo: Partial<OrgatexRepository>): DummyOrgatexService {
  return new DummyOrgatexService(repo as OrgatexRepository, new OrgatexFaultState());
}

async function errorOf(promise: Promise<unknown>): Promise<DomainError> {
  const error: unknown = await promise.catch((e: unknown) => e);
  if (!(error instanceof DomainError))
    throw new Error(`expected DomainError, got ${String(error)}`);
  return error;
}

describe('DummyOrgatexService', () => {
  describe('read side', () => {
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
        const error = await errorOf(service[method]('B-X'));
        expect(error).toMatchObject({ code: 'BATCH_NOT_FOUND', details: { batchId: 'B-X' } });
      },
    );
  });

  describe('setStatus (U-06)', () => {
    it('is a no-op for a batch that is already WEIGHING', async () => {
      const updateStatusIf = jest.fn();
      const service = serviceWith({
        findBatch: () => Promise.resolve({ ...row, status: 'WEIGHING' }),
        updateStatusIf,
      });
      await expect(service.setStatus('B-1', 'WEIGHING')).resolves.toMatchObject({
        status: 'WEIGHING',
      });
      expect(updateStatusIf).not.toHaveBeenCalled();
    });

    it.each([
      ['QUEUED', 'BATCH_NOT_RELEASED'],
      ['CANCELLED', 'BATCH_NOT_RELEASED'],
      ['WEIGHED', 'BATCH_ALREADY_WEIGHED'],
    ] as const)('refuses a %s batch with %s', async (status, code) => {
      const service = serviceWith({ findBatch: () => Promise.resolve({ ...row, status }) });
      expect((await errorOf(service.setStatus('B-1', 'WEIGHING'))).code).toBe(code);
    });

    it('re-evaluates when the status moved concurrently', async () => {
      const findBatch = jest
        .fn()
        .mockResolvedValueOnce(row)
        .mockResolvedValueOnce({ ...row, status: 'WEIGHED' });
      const service = serviceWith({ findBatch, updateStatusIf: () => Promise.resolve(false) });
      expect((await errorOf(service.setStatus('B-1', 'WEIGHING'))).code).toBe(
        'BATCH_ALREADY_WEIGHED',
      );
    });
  });

  describe('postConsumption', () => {
    it.each([undefined, '', 'has space', 'x'.repeat(129)])(
      'rejects Idempotency-Key %p with VALIDATION_FAILED',
      async (key) => {
        const service = serviceWith({});
        const error = await errorOf(service.postConsumption('B-1', key, request));
        expect(error.code).toBe('VALIDATION_FAILED');
        expect(error.details).toMatchObject({ fields: [{ field: 'Idempotency-Key' }] });
      },
    );

    it('returns the stored receipt for a replay with the same body', async () => {
      const create = jest.fn();
      const service = serviceWith({
        findBatch: () => Promise.resolve({ ...row, status: 'WEIGHED' }),
        findPosting: () => Promise.resolve(stored),
        createPostingAndMarkWeighed: create,
      });
      await expect(service.postConsumption('B-1', 'K-1', request)).resolves.toEqual(receipt);
      expect(create).not.toHaveBeenCalled();
    });

    it('answers IDEMPOTENCY_CONFLICT for the same key with a different body', async () => {
      const service = serviceWith({
        findBatch: () => Promise.resolve(row),
        findPosting: () => Promise.resolve(stored),
      });
      const changed = { ...request, operator: 'Someone else' };
      expect((await errorOf(service.postConsumption('B-1', 'K-1', changed))).code).toBe(
        'IDEMPOTENCY_CONFLICT',
      );
    });

    it('returns the winner when a concurrent request stored the same key first', async () => {
      const findPosting = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(stored);
      const service = serviceWith({
        findBatch: () => Promise.resolve(row),
        findPosting,
        createPostingAndMarkWeighed: () => Promise.reject(new DuplicateIdempotencyKeyError('K-1')),
      });
      await expect(service.postConsumption('B-1', 'K-1', request)).resolves.toEqual(receipt);
    });

    it('replays the winner when a concurrent same-key request left the batch WEIGHED', async () => {
      const findPosting = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(stored);
      const service = serviceWith({
        findBatch: () => Promise.resolve(row),
        findPosting,
        createPostingAndMarkWeighed: () => Promise.reject(new BatchNotPostableError('B-1')),
      });
      await expect(service.postConsumption('B-1', 'K-1', request)).resolves.toEqual(receipt);
    });

    it('reports the new batch state when it changed before the posting was stored', async () => {
      const findBatch = jest
        .fn()
        .mockResolvedValueOnce(row)
        .mockResolvedValueOnce({ ...row, status: 'WEIGHED' });
      const service = serviceWith({
        findBatch,
        findPosting: () => Promise.resolve(null),
        createPostingAndMarkWeighed: () => Promise.reject(new BatchNotPostableError('B-1')),
      });
      expect((await errorOf(service.postConsumption('B-1', 'K-2', request))).code).toBe(
        'BATCH_ALREADY_WEIGHED',
      );
    });

    it('rethrows unexpected repository errors', async () => {
      const service = serviceWith({
        findBatch: () => Promise.resolve(row),
        findPosting: () => Promise.resolve(null),
        createPostingAndMarkWeighed: () => Promise.reject(new Error('db down')),
      });
      await expect(service.postConsumption('B-1', 'K-3', request)).rejects.toThrow('db down');
    });
  });

  describe('hashRequest', () => {
    it('ignores object key order but not values', () => {
      const reordered = JSON.parse(
        '{"lines":[{"result":"IN_TOLERANCE","scaleId":"scale-3kg","uom":"g","actualMg":1001,' +
          '"targetMg":1000,"lotNo":"L-1","dyestuffCode":"DYE-1","seq":1}],' +
          '"completedAt":"2026-11-05T07:40:00.000Z","operator":"R. Karim","sessionId":"SES-1"}',
      ) as ConsumptionRequestDto;
      expect(hashRequest(reordered)).toBe(hashRequest(request));
      const changedLine = { ...request, lines: [{ ...request.lines[0], actualMg: 1002 }] };
      expect(hashRequest(changedLine)).not.toBe(hashRequest(request));
    });
  });
});
