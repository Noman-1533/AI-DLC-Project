import { Logger } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error';
import { DummyPrinterAdapter } from './dummy-printer.adapter';
import { PrintTicket } from './printer.gateway';

const BASE = 'http://printer.test/api';
const TICKET: PrintTicket = {
  batchId: 'B-24187',
  header: 'FCI DYEING — WEIGHING TICKET',
  lines: ['Batch    B-24187'],
  barcode: { symbology: 'CODE128', data: 'B-24187' },
};
const RECEIPT = {
  ticketId: 'TKT-000001',
  batchId: 'B-24187',
  receivedAt: '2026-11-06T10:45:00.000Z',
  content: 'FCI DYEING — WEIGHING TICKET\nBatch    B-24187\n[CODE 128: B-24187]\nB-24187',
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

describe('DummyPrinterAdapter (mocked fetch)', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  const adapter = new DummyPrinterAdapter({ baseUrl: `${BASE}/`, timeoutMs: 2000 });

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('POSTs the ticket as JSON to /tickets and returns the receipt', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ...RECEIPT, extra: 'ignored' }));
    await expect(adapter.printTicket(TICKET)).resolves.toEqual(RECEIPT);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/tickets`);
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: expect.any(AbortSignal) as unknown,
    });
    expect(JSON.parse(init?.body as string)).toEqual(TICKET);
  });

  it('GETs /printer/status', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { online: false }));
    await expect(adapter.getStatus()).resolves.toEqual({ online: false });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/printer/status`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET', body: undefined });
  });

  describe('400: the ticket is rejected → VALIDATION_FAILED (plan decision 4)', () => {
    it("carries the printer's details", async () => {
      const details = { fields: [{ field: 'lines', constraints: ['lines must not be empty'] }] };
      fetchMock.mockResolvedValue(
        jsonResponse(400, { error: { code: 'VALIDATION_FAILED', message: 'x', details } }),
      );
      const error = await errorOf(adapter.printTicket(TICKET));
      expect(error).toMatchObject({ code: 'VALIDATION_FAILED', httpStatus: 400, details });
    });

    it.each([
      ['a non-JSON body', () => new Response('bad', { status: 400 })],
      ['a null body', () => jsonResponse(400, null)],
      ['no details', () => jsonResponse(400, { error: { code: 'VALIDATION_FAILED' } })],
      ['non-object details', () => jsonResponse(400, { error: { details: 'bad' } })],
    ])('with %s → empty details', async (_label, response) => {
      fetchMock.mockResolvedValue(response());
      const error = await errorOf(adapter.printTicket(TICKET));
      expect(error).toMatchObject({ code: 'VALIDATION_FAILED', details: {} });
    });
  });

  it.each([
    ['HTTP 503', () => fetchMock.mockResolvedValue(jsonResponse(503, {})), 'HTTP 503'],
    ['HTTP 500', () => fetchMock.mockResolvedValue(jsonResponse(500, {})), 'HTTP 500'],
    ['HTTP 404', () => fetchMock.mockResolvedValue(jsonResponse(404, {})), 'HTTP 404'],
    [
      'a network error',
      () => fetchMock.mockRejectedValue(new TypeError('fetch failed')),
      'TypeError: fetch failed',
    ],
    [
      'a timeout',
      () => fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
      'TimeoutError',
    ],
    ['a non-Error rejection', () => fetchMock.mockRejectedValue('socket closed'), 'socket closed'],
    [
      'invalid JSON',
      () => fetchMock.mockResolvedValue(new Response('<html>', { status: 201 })),
      'SyntaxError',
    ],
    ['a null body', () => fetchMock.mockResolvedValue(jsonResponse(201, null)), 'malformed'],
    [
      'a receipt without ticketId',
      () => fetchMock.mockResolvedValue(jsonResponse(201, { ...RECEIPT, ticketId: 1 })),
      'malformed',
    ],
    [
      'a receipt with a bad receivedAt',
      () => fetchMock.mockResolvedValue(jsonResponse(201, { ...RECEIPT, receivedAt: 'today' })),
      'malformed',
    ],
    [
      'a receipt without content',
      () => fetchMock.mockResolvedValue(jsonResponse(201, { ...RECEIPT, content: undefined })),
      'malformed',
    ],
  ])('print: maps %s to PRINTER_UNAVAILABLE', async (_label, arrange, reason) => {
    arrange();
    const error = await errorOf(adapter.printTicket(TICKET));
    expect(error).toMatchObject({ code: 'PRINTER_UNAVAILABLE', httpStatus: 503 });
    expect(error.details).toEqual({ reason: expect.stringContaining(reason) as unknown });
  });

  it.each([
    ['HTTP 503', () => fetchMock.mockResolvedValue(jsonResponse(503, {})), 'HTTP 503'],
    [
      'a network error',
      () => fetchMock.mockRejectedValue(new TypeError('fetch failed')),
      'TypeError: fetch failed',
    ],
  ])('status: maps %s to PRINTER_UNAVAILABLE', async (_label, arrange, reason) => {
    arrange();
    expect((await errorOf(adapter.getStatus())).details).toEqual({
      reason: expect.stringContaining(reason) as unknown,
    });
  });

  it('status: a 400 is PRINTER_UNAVAILABLE (only a ticket can be rejected)', async () => {
    fetchMock.mockResolvedValue(jsonResponse(400, {}));
    expect(await errorOf(adapter.getStatus())).toMatchObject({
      code: 'PRINTER_UNAVAILABLE',
      details: { reason: 'Error: HTTP 400' },
    });
  });

  it.each([
    ['a null body', null],
    ['a non-boolean online', { online: 'yes' }],
  ])('status: maps %s to PRINTER_UNAVAILABLE', async (_label, body) => {
    fetchMock.mockResolvedValue(jsonResponse(200, body));
    expect(await errorOf(adapter.getStatus())).toMatchObject({
      code: 'PRINTER_UNAVAILABLE',
      details: { reason: 'malformed response' },
    });
  });
});
