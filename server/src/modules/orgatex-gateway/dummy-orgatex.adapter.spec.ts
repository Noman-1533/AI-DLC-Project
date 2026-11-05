import { Logger } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { DummyOrgatexAdapter } from './dummy-orgatex.adapter';

const BASE = 'http://orgatex.test/api';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.catch((e: unknown) => e);
  if (!(error instanceof DomainError))
    throw new Error(`expected DomainError, got ${String(error)}`);
  return error.code;
}

describe('DummyOrgatexAdapter (mocked fetch)', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  const adapter = new DummyOrgatexAdapter({ baseUrl: `${BASE}/`, timeoutMs: 2000 });

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('GETs /batches?stationId=… and returns the items', async () => {
    const items = [{ batchId: 'B-24187' }];
    fetchMock.mockResolvedValue(jsonResponse(200, { items }));

    await expect(adapter.listBatches('STN-01')).resolves.toEqual(items);
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/batches?stationId=STN-01`,
      expect.objectContaining({ signal: expect.any(AbortSignal) as unknown }),
    );
  });

  it('URL-encodes the batch id', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { batchId: 'B 1' }));
    await adapter.getBatch('B 1');
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/batches/B%201`);
  });

  it('returns the recipe body', async () => {
    const recipe = { batchId: 'B-24187', shade: 'Teal 4C', items: [{ seq: 1 }] };
    fetchMock.mockResolvedValue(jsonResponse(200, recipe));
    await expect(adapter.getRecipe('B-24187')).resolves.toEqual(recipe);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/batches/B-24187/recipe`);
  });

  it('maps HTTP 404 to BATCH_NOT_FOUND', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { error: { code: 'BATCH_NOT_FOUND' } }));
    expect(await codeOf(adapter.getBatch('B-0'))).toBe('BATCH_NOT_FOUND');
    fetchMock.mockResolvedValue(jsonResponse(404, {}));
    expect(await codeOf(adapter.getRecipe('B-0'))).toBe('BATCH_NOT_FOUND');
  });

  it.each([500, 502, 503])('maps HTTP %i to ORGATEX_UNAVAILABLE', async (status) => {
    fetchMock.mockResolvedValue(jsonResponse(status, {}));
    expect(await codeOf(adapter.getBatch('B-24187'))).toBe('ORGATEX_UNAVAILABLE');
  });

  it('maps a 404 on the queue (no batch id) to ORGATEX_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, {}));
    expect(await codeOf(adapter.listBatches('STN-01'))).toBe('ORGATEX_UNAVAILABLE');
  });

  it('maps a network error to ORGATEX_UNAVAILABLE', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await codeOf(adapter.listBatches('STN-01'))).toBe('ORGATEX_UNAVAILABLE');
  });

  it('maps a timeout to ORGATEX_UNAVAILABLE', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation timed out', 'TimeoutError'));
    const error: unknown = await adapter.getRecipe('B-24187').catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: 'ORGATEX_UNAVAILABLE',
      details: { reason: expect.stringContaining('TimeoutError') as unknown },
    });
  });

  it('maps non-JSON or malformed bodies to ORGATEX_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
    expect(await codeOf(adapter.getBatch('B-24187'))).toBe('ORGATEX_UNAVAILABLE');
    fetchMock.mockResolvedValue(jsonResponse(200, { nope: true }));
    expect(await codeOf(adapter.listBatches('STN-01'))).toBe('ORGATEX_UNAVAILABLE');
    fetchMock.mockResolvedValue(jsonResponse(200, { batchId: 'B-24187' }));
    expect(await codeOf(adapter.getRecipe('B-24187'))).toBe('ORGATEX_UNAVAILABLE');
  });
});
