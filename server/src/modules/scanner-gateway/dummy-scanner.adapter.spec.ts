import { Logger } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { DummyScannerAdapter } from './dummy-scanner.adapter';

const BASE = 'http://scanner.test/api';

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

describe('DummyScannerAdapter (mocked fetch)', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  const adapter = new DummyScannerAdapter({ baseUrl: `${BASE}//`, timeoutMs: 1000 });

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('GETs /scanner/status and returns online and the last scan', async () => {
    const lastScan = { code: 'B-24187', scannedAt: '2026-11-06T10:30:00.000Z' };
    fetchMock.mockResolvedValue(jsonResponse(200, { online: true, lastScan }));
    await expect(adapter.getStatus()).resolves.toEqual({ online: true, lastScan });
    expect(fetchMock.mock.calls[0]).toEqual([
      `${BASE}/scanner/status`,
      expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) as unknown }),
    ]);
  });

  it('passes offline through and defaults a missing last scan to null', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { online: false }));
    await expect(adapter.getStatus()).resolves.toEqual({ online: false, lastScan: null });
  });

  it.each([
    ['HTTP 503', () => fetchMock.mockResolvedValue(jsonResponse(503, {})), 'HTTP 503'],
    [
      'a network error',
      () => fetchMock.mockRejectedValue(new TypeError('fetch failed')),
      'TypeError: fetch failed',
    ],
    ['a non-Error rejection', () => fetchMock.mockRejectedValue('socket closed'), 'socket closed'],
    [
      'invalid JSON',
      () => fetchMock.mockResolvedValue(new Response('<html>', { status: 200 })),
      'SyntaxError',
    ],
    ['a null body', () => fetchMock.mockResolvedValue(jsonResponse(200, null)), 'malformed'],
    [
      'a non-boolean online',
      () => fetchMock.mockResolvedValue(jsonResponse(200, { online: 'yes' })),
      'malformed',
    ],
  ])('maps %s to SCANNER_UNAVAILABLE', async (_label, arrange, reason) => {
    arrange();
    const error = await errorOf(adapter.getStatus());
    expect(error).toMatchObject({ code: 'SCANNER_UNAVAILABLE', httpStatus: 503 });
    expect(error.details).toEqual({ reason: expect.stringContaining(reason) as unknown });
  });
});
