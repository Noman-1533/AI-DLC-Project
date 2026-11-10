import { Logger } from '@nestjs/common';
import type { AppConfig } from '../../../shared/config/app-config';
import { DomainError } from '../../../shared/errors/domain-error';
import type { OrgatexGateway } from '../../orgatex-gateway/orgatex.gateway';
import type { PrinterGateway } from '../../printer-gateway/printer.gateway';
import type { ScaleGateway } from '../../scale-gateway/scale.gateway';
import { StationStatusService } from './station-status.service';

describe('StationStatusService (mocked gateways, story 013)', () => {
  const NOW = Date.parse('2026-11-10T08:00:00.000Z');
  let scales: { getStatus: jest.Mock };
  let scanner: { getStatus: jest.Mock };
  let printer: { getStatus: jest.Mock };
  let orgatex: { listBatches: jest.Mock };
  let service: StationStatusService;

  beforeAll(() => Logger.overrideLogger(false));
  beforeEach(() => {
    scales = {
      getStatus: jest.fn((scaleId: string) =>
        Promise.resolve({ scaleId, online: true, isStable: true }),
      ),
    };
    scanner = { getStatus: jest.fn().mockResolvedValue({ online: true, lastScan: null }) };
    printer = { getStatus: jest.fn().mockResolvedValue({ online: true }) };
    orgatex = { listBatches: jest.fn().mockResolvedValue([]) };
    service = new StationStatusService(
      scales as unknown as ScaleGateway,
      scanner,
      printer as unknown as PrinterGateway,
      orgatex as unknown as OrgatexGateway,
      { stationId: 'STN-01', stationStatusTimeoutMs: 50 } as AppConfig,
      { now: () => NOW },
    );
  });

  it('all healthy → five online entries stamped with checkedAt; OrgaTEX probed with this station', async () => {
    const status = await service.getStatus();
    expect(status.scale3kg).toEqual({
      state: 'online',
      errorCode: null,
      checkedAt: '2026-11-10T08:00:00.000Z',
    });
    expect(Object.values(status).every((e) => e.state === 'online')).toBe(true);
    expect(orgatex.listBatches).toHaveBeenCalledWith('STN-01');
    expect(scales.getStatus.mock.calls.map((c) => c[0] as string)).toEqual([
      'scale-3kg',
      'scale-32kg',
    ]);
  });

  it('a device that reports offline → that entry offline with its own code', async () => {
    scales.getStatus.mockImplementation((scaleId: string) =>
      Promise.resolve({ scaleId, online: scaleId !== 'scale-32kg', isStable: false }),
    );
    printer.getStatus.mockResolvedValue({ online: false });
    const status = await service.getStatus();
    expect(status.scale32kg).toMatchObject({ state: 'offline', errorCode: 'SCALE_UNAVAILABLE' });
    expect(status.printer).toMatchObject({ state: 'offline', errorCode: 'PRINTER_UNAVAILABLE' });
    expect(status.scale3kg.state).toBe('online');
  });

  it('a gateway error keeps its DomainError code; any other failure gets the entry’s code', async () => {
    scanner.getStatus.mockRejectedValue(new DomainError('SCANNER_UNAVAILABLE', 'down'));
    orgatex.listBatches.mockRejectedValue(new Error('socket hang up'));
    scales.getStatus.mockRejectedValue('not even an Error');
    const status = await service.getStatus();
    expect(status.scanner.errorCode).toBe('SCANNER_UNAVAILABLE');
    expect(status.orgatex.errorCode).toBe('ORGATEX_UNAVAILABLE');
    expect(status.scale3kg.errorCode).toBe('SCALE_UNAVAILABLE');
  });

  it('a hanging check → only that entry offline, and the answer comes back in bounded time (AC3)', async () => {
    printer.getStatus.mockReturnValue(new Promise(() => undefined)); // never settles
    const started = Date.now();
    const status = await service.getStatus();
    expect(Date.now() - started).toBeLessThan(1000);
    expect(status.printer).toMatchObject({ state: 'offline', errorCode: 'PRINTER_UNAVAILABLE' });
    expect(status.orgatex.state).toBe('online');
  });
});
