import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DUMMY_PRINTER_ADAPTER_OPTIONS,
  DummyPrinterAdapter,
} from '../src/modules/printer-gateway/dummy-printer.adapter';
import {
  PRINTER_GATEWAY,
  PrinterGateway,
  PrintTicket,
} from '../src/modules/printer-gateway/printer.gateway';
import { createTestApp } from './test-app';

const TICKET: PrintTicket = {
  batchId: 'B-24187',
  header: 'FCI DYEING — WEIGHING TICKET',
  lines: ['Batch    B-24187', 'ALL WITHIN TOLERANCE'],
  barcode: { symbology: 'CODE128', data: 'B-24187' },
};

describe('PRINTER_GATEWAY over the real HTTP training contract (story 005/002, SC-1)', () => {
  let app: INestApplication;
  let gateway: PrinterGateway;
  let base: string;

  const post = (path: string, body?: object) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    base = `http://127.0.0.1:${port}/api`;
    gateway = new DummyPrinterAdapter({ baseUrl: base, timeoutMs: 2000 });
  });
  beforeEach(async () => {
    await post('/_sim/reset');
  });
  afterAll(async () => {
    await app.close();
  });

  it('binds PRINTER_GATEWAY to DummyPrinterAdapter configured from PRINTER_BASE_URL / PRINTER_TIMEOUT_MS', () => {
    expect(app.get(PRINTER_GATEWAY)).toBeInstanceOf(DummyPrinterAdapter);
    expect(app.get(DUMMY_PRINTER_ADAPTER_OPTIONS)).toEqual({
      baseUrl: process.env.PRINTER_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}/api`,
      timeoutMs: Number(process.env.PRINTER_TIMEOUT_MS ?? 2000),
    });
  });

  it('prints a ticket and returns the receipt with the preview (AC1)', async () => {
    const receipt = await gateway.printTicket(TICKET);
    expect(receipt).toMatchObject({ ticketId: 'TKT-000001', batchId: 'B-24187' });
    expect(receipt.content.split('\n')[0]).toBe('FCI DYEING — WEIGHING TICKET');
    expect(Date.parse(receipt.receivedAt)).not.toBeNaN();
  });

  it('fault → PRINTER_UNAVAILABLE and status offline; Retry after restore prints (AC2-AC4)', async () => {
    await expect(gateway.getStatus()).resolves.toEqual({ online: true });
    await post('/_sim/printer/fault', { unavailable: true });

    await expect(gateway.printTicket(TICKET)).rejects.toMatchObject({
      code: 'PRINTER_UNAVAILABLE',
      httpStatus: 503,
    });
    await expect(gateway.getStatus()).resolves.toEqual({ online: false });

    await post('/_sim/printer/fault', { unavailable: false });
    await expect(gateway.getStatus()).resolves.toEqual({ online: true });
    await expect(gateway.printTicket(TICKET)).resolves.toMatchObject({ ticketId: 'TKT-000001' });
  });

  it('a ticket the printer rejects is VALIDATION_FAILED, not an outage (plan decision 4)', async () => {
    const error: unknown = await gateway
      .printTicket({ ...TICKET, lines: [] })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'VALIDATION_FAILED', httpStatus: 400 });
    expect((error as { details: { fields: { field: string }[] } }).details.fields[0].field).toBe(
      'lines',
    );
  });

  it('maps an unreachable printer service to PRINTER_UNAVAILABLE (503)', async () => {
    const offline = new DummyPrinterAdapter({ baseUrl: 'http://127.0.0.1:9/api', timeoutMs: 500 });
    await expect(offline.printTicket(TICKET)).rejects.toMatchObject({
      code: 'PRINTER_UNAVAILABLE',
    });
    await expect(offline.getStatus()).rejects.toMatchObject({ code: 'PRINTER_UNAVAILABLE' });
  });
});
