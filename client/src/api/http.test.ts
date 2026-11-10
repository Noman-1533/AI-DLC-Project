import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_UNREACHABLE, request } from './http';

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? '' : JSON.stringify(body), { status });

describe('request (the only fetch)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('GET /api/... returns the parsed body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(answer(200, { ok: 1 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(request('GET', '/station/batches')).resolves.toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledWith('/api/station/batches', {
      method: 'GET',
      headers: undefined,
      body: undefined,
    });
  });

  it('POST sends a JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(answer(201, { sessionId: 'S' }));
    vi.stubGlobal('fetch', fetchMock);
    await request('POST', '/station/sessions', { batchId: 'B-1', operatorId: 'OP-1' });
    expect(fetchMock).toHaveBeenCalledWith('/api/station/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"batchId":"B-1","operatorId":"OP-1"}',
    });
  });

  it('an empty 2xx body resolves to undefined', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(200)));
    await expect(request('POST', '/x')).resolves.toBeUndefined();
  });

  it("a server error envelope becomes ApiError with the server's code, status and details", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        answer(409, {
          error: {
            code: 'BATCH_NOT_RELEASED',
            message: 'not released',
            details: { batchId: 'B-2' },
          },
        }),
      ),
    );
    const error = await request('POST', '/station/sessions').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'BATCH_NOT_RELEASED',
      message: 'not released',
      details: { batchId: 'B-2' },
    });
  });

  it('a network failure → NETWORK_UNREACHABLE', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('GET', '/station/status')).rejects.toMatchObject({
      status: 0,
      code: NETWORK_UNREACHABLE,
    });
  });

  it.each([
    [502, undefined],
    [500, { message: 'not our envelope' }],
    [404, { error: 'plain string' }],
  ])('HTTP %i without the WeighingMS envelope → NETWORK_UNREACHABLE', async (status, body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(status, body)));
    await expect(request('GET', '/station/status')).rejects.toMatchObject({
      status,
      code: NETWORK_UNREACHABLE,
    });
  });

  it('a body that is not JSON is treated as no body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 502 })));
    await expect(request('GET', '/x')).rejects.toMatchObject({ code: NETWORK_UNREACHABLE });
  });
});
