import { Logger } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { DummyScaleAdapter } from './dummy-scale.adapter';

const BASE = 'http://scales.test/api';
const reading = {
  scaleId: 'scale-3kg',
  weightMg: 94200,
  isStable: true,
  isOverCapacity: false,
  timestamp: '2026-11-06T07:00:00.000Z',
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function errorOf(promise: Promise<unknown>): Promise<DomainError> {
  const error: unknown = await promise.catch((e: unknown) => e);
  if (!(error instanceof DomainError))
    throw new Error(`expected DomainError, got ${String(error)}`);
  return error;
}

describe('DummyScaleAdapter (mocked fetch)', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  const adapter = new DummyScaleAdapter({ baseUrl: `${BASE}/`, timeoutMs: 1000 });

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('GETs /scales and returns the items', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { items: [{ scaleId: 'scale-3kg' }] }));
    await expect(adapter.listScales()).resolves.toEqual([{ scaleId: 'scale-3kg' }]);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/scales`);
  });

  it('GETs the URL-encoded status and weight paths', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { scaleId: 'a b', online: true, isStable: true }),
    );
    await adapter.getStatus('a b');
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/scales/a%20b/status`);

    fetchMock.mockResolvedValue(jsonResponse(200, reading));
    await expect(adapter.readWeight('scale-3kg')).resolves.toEqual(reading);
    expect(fetchMock.mock.calls[1]).toEqual([
      `${BASE}/scales/scale-3kg/weight`,
      expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) as unknown }),
    ]);
  });

  it('POSTs tare and returns the reading', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ...reading, weightMg: 0 }));
    await expect(adapter.tare('scale-3kg')).resolves.toMatchObject({ weightMg: 0 });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/scales/scale-3kg/tare`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  });

  it('maps 404 on a scale path to SCALE_NOT_FOUND', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, {}));
    expect(await errorOf(adapter.readWeight('scale-99'))).toMatchObject({
      code: 'SCALE_NOT_FOUND',
      details: { scaleId: 'scale-99' },
    });
  });

  it.each([500, 503])('maps HTTP %i to SCALE_UNAVAILABLE', async (status) => {
    fetchMock.mockResolvedValue(jsonResponse(status, {}));
    expect((await errorOf(adapter.readWeight('scale-3kg'))).code).toBe('SCALE_UNAVAILABLE');
  });

  it('maps a 404 on the list (no scale id) to SCALE_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, {}));
    expect((await errorOf(adapter.listScales())).code).toBe('SCALE_UNAVAILABLE');
  });

  it('maps network errors, timeouts and non-Error rejections to SCALE_UNAVAILABLE', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect((await errorOf(adapter.listScales())).code).toBe('SCALE_UNAVAILABLE');
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    expect((await errorOf(adapter.readWeight('scale-3kg'))).details).toMatchObject({
      reason: expect.stringContaining('TimeoutError') as unknown,
    });
    fetchMock.mockRejectedValue('socket closed');
    expect((await errorOf(adapter.tare('scale-3kg'))).details).toEqual({ reason: 'socket closed' });
  });

  it('maps non-JSON or malformed bodies to SCALE_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
    expect((await errorOf(adapter.getStatus('scale-3kg'))).code).toBe('SCALE_UNAVAILABLE');
    fetchMock.mockResolvedValue(jsonResponse(200, { nope: true }));
    expect((await errorOf(adapter.listScales())).code).toBe('SCALE_UNAVAILABLE');
    fetchMock.mockResolvedValue(jsonResponse(200, { ...reading, weightMg: 94.2 }));
    expect((await errorOf(adapter.readWeight('scale-3kg'))).code).toBe('SCALE_UNAVAILABLE');
    fetchMock.mockResolvedValue(jsonResponse(200, { scaleId: 'scale-3kg', online: 'yes' }));
    expect((await errorOf(adapter.getStatus('scale-3kg'))).code).toBe('SCALE_UNAVAILABLE');
    fetchMock.mockResolvedValue(jsonResponse(200, null));
    expect((await errorOf(adapter.readWeight('scale-3kg'))).code).toBe('SCALE_UNAVAILABLE');
    fetchMock.mockResolvedValue(jsonResponse(200, { ...reading, isStable: 'yes' }));
    expect((await errorOf(adapter.tare('scale-3kg'))).code).toBe('SCALE_UNAVAILABLE');
  });
});
