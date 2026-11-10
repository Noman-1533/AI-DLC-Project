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

  it('logs one debug line per call: method, path and status only (no body or headers)', async () => {
    const debug = jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    try {
      fetchMock.mockResolvedValue(jsonResponse(200, { postingId: 'P-1', receivedAt: 'now' }));
      await adapter.postConsumption('B-24187', 'SES-SECRET-KEY', {
        sessionId: 'SES-1',
        operator: 'R. Karim',
      } as never);
      fetchMock.mockResolvedValue(jsonResponse(404, {}));
      await adapter.getBatch('B-0').catch(() => undefined);
      expect(debug.mock.calls.map((c) => c[0])).toEqual([
        'POST /batches/B-24187/consumption -> 200',
        'GET /batches/B-0 -> 404',
      ]);
    } finally {
      debug.mockRestore();
    }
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

  describe('write side (bolt 002)', () => {
    const consumption = {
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
          uom: 'g' as const,
          scaleId: 'scale-3kg',
          result: 'IN_TOLERANCE' as const,
        },
      ],
    };
    const receipt = { postingId: 'p-1', batchId: 'B-1', receivedAt: '2026-11-05T07:40:01.000Z' };

    it('POSTs { status: WEIGHING } to /batches/:id/status', async () => {
      fetchMock.mockResolvedValue(jsonResponse(200, { batchId: 'B-1', status: 'WEIGHING' }));
      await expect(adapter.setBatchWeighing('B-1')).resolves.toMatchObject({ status: 'WEIGHING' });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(`${BASE}/batches/B-1/status`);
      expect(init).toMatchObject({ method: 'POST', body: '{"status":"WEIGHING"}' });
      expect(init?.headers).toMatchObject({ 'content-type': 'application/json' });
    });

    it('POSTs the consumption with the Idempotency-Key header and returns the receipt', async () => {
      fetchMock.mockResolvedValue(jsonResponse(200, receipt));
      await expect(adapter.postConsumption('B-1', 'K-1', consumption)).resolves.toEqual(receipt);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(`${BASE}/batches/B-1/consumption`);
      expect(init).toMatchObject({ method: 'POST', body: JSON.stringify(consumption) });
      expect(init?.headers).toMatchObject({ 'Idempotency-Key': 'K-1' });
    });

    it.each([
      [409, 'BATCH_NOT_RELEASED'],
      [409, 'BATCH_ALREADY_WEIGHED'],
      [409, 'IDEMPOTENCY_CONFLICT'],
      [400, 'VALIDATION_FAILED'],
      [404, 'BATCH_NOT_FOUND'],
    ])('passes HTTP %i %s through with its message and details', async (status, code) => {
      fetchMock.mockResolvedValue(
        jsonResponse(status, { error: { code, message: 'from OrgaTEX', details: { a: 1 } } }),
      );
      const error: unknown = await adapter
        .postConsumption('B-1', 'K-1', consumption)
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ code, message: 'from OrgaTEX', details: { a: 1 } });
    });

    it('fills in a missing message or details on a passed-through error', async () => {
      fetchMock.mockResolvedValue(jsonResponse(409, { error: { code: 'BATCH_NOT_RELEASED' } }));
      const error: unknown = await adapter.setBatchWeighing('B-1').catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: 'BATCH_NOT_RELEASED',
        message: 'BATCH_NOT_RELEASED',
        details: {},
      });
    });

    it('treats unknown codes, non-JSON 4xx and a 503 from the dummy as ORGATEX_UNAVAILABLE', async () => {
      fetchMock.mockResolvedValue(jsonResponse(409, { error: { code: 'SOMETHING_ELSE' } }));
      expect(await codeOf(adapter.setBatchWeighing('B-1'))).toBe('ORGATEX_UNAVAILABLE');
      fetchMock.mockResolvedValue(new Response('nope', { status: 400 }));
      expect(await codeOf(adapter.setBatchWeighing('B-1'))).toBe('ORGATEX_UNAVAILABLE');
      fetchMock.mockResolvedValue(jsonResponse(400, {}));
      expect(await codeOf(adapter.setBatchWeighing('B-1'))).toBe('ORGATEX_UNAVAILABLE');
      fetchMock.mockResolvedValue(
        jsonResponse(503, { error: { code: 'ORGATEX_UNAVAILABLE', message: 'down' } }),
      );
      expect(await codeOf(adapter.postConsumption('B-1', 'K-1', consumption))).toBe(
        'ORGATEX_UNAVAILABLE',
      );
    });

    it('treats a malformed receipt or a non-Error rejection as ORGATEX_UNAVAILABLE', async () => {
      fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
      expect(await codeOf(adapter.postConsumption('B-1', 'K-1', consumption))).toBe(
        'ORGATEX_UNAVAILABLE',
      );
      fetchMock.mockRejectedValue('socket closed');
      const error: unknown = await adapter
        .postConsumption('B-1', 'K-1', consumption)
        .catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: 'ORGATEX_UNAVAILABLE',
        details: { reason: 'socket closed' },
      });
    });
  });
});
