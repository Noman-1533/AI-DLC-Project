import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { AppConfig } from '../../../shared/config/app-config';
import { DomainError, type ErrorCode } from '../../../shared/errors/domain-error';
import { ORGATEX_GATEWAY, type OrgatexGateway } from '../../orgatex-gateway/orgatex.gateway';
import { PRINTER_GATEWAY, type PrinterGateway } from '../../printer-gateway/printer.gateway';
import { SCALE_GATEWAY, type ScaleGateway } from '../../scale-gateway/scale.gateway';
import { SCANNER_GATEWAY, type ScannerGateway } from '../../scanner-gateway/scanner.gateway';
import { FLOOR_SCALE_ID, PRECISION_SCALE_ID } from '../domain/scale-selection';

export interface DeviceHealth {
  state: 'online' | 'offline' | 'unknown';
  errorCode: string | null;
  checkedAt: string;
}

export interface StationStatus {
  scale3kg: DeviceHealth;
  scale32kg: DeviceHealth;
  scanner: DeviceHealth;
  printer: DeviceHealth;
  orgatex: DeviceHealth;
}

type Check = () => Promise<boolean>;

/**
 * Story 013: the health of the five dependencies for the status strip. All checks run in
 * parallel, each with its own timeout; a check that fails, says offline or does not answer in
 * time marks ONLY its own entry offline, with that dependency's error code.
 */
@Injectable()
export class StationStatusService {
  private readonly logger = new Logger(StationStatusService.name);

  constructor(
    @Inject(SCALE_GATEWAY) private readonly scales: ScaleGateway,
    @Inject(SCANNER_GATEWAY) private readonly scanner: ScannerGateway,
    @Inject(PRINTER_GATEWAY) private readonly printer: PrinterGateway,
    @Inject(ORGATEX_GATEWAY) private readonly orgatex: OrgatexGateway,
    private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async getStatus(): Promise<StationStatus> {
    const scale =
      (scaleId: string): Check =>
      async () =>
        (await this.scales.getStatus(scaleId)).online;
    const [scale3kg, scale32kg, scanner, printer, orgatex] = await Promise.all([
      this.check('scale3kg', 'SCALE_UNAVAILABLE', scale(PRECISION_SCALE_ID)),
      this.check('scale32kg', 'SCALE_UNAVAILABLE', scale(FLOOR_SCALE_ID)),
      this.check(
        'scanner',
        'SCANNER_UNAVAILABLE',
        async () => (await this.scanner.getStatus()).online,
      ),
      this.check(
        'printer',
        'PRINTER_UNAVAILABLE',
        async () => (await this.printer.getStatus()).online,
      ),
      // No status call on the OrgaTEX port: reading this station's queue is the probe (design 5).
      this.check('orgatex', 'ORGATEX_UNAVAILABLE', async () => {
        await this.orgatex.listBatches(this.config.stationId);
        return true;
      }),
    ]);
    return { scale3kg, scale32kg, scanner, printer, orgatex };
  }

  private async check(name: string, offlineCode: ErrorCode, probe: Check): Promise<DeviceHealth> {
    const timeoutMs = this.config.stationStatusTimeoutMs;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new CheckTimeout(timeoutMs)), timeoutMs);
    });
    try {
      const online = await Promise.race([probe(), timeout]);
      return this.health(online ? null : offlineCode);
    } catch (error) {
      const code = error instanceof DomainError ? error.code : offlineCode;
      this.logger.warn(
        `Status check ${name} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return this.health(code);
    } finally {
      clearTimeout(timer);
    }
  }

  private health(errorCode: string | null): DeviceHealth {
    return {
      state: errorCode === null ? 'online' : 'offline',
      errorCode,
      checkedAt: new Date(this.clock.now()).toISOString(),
    };
  }
}

class CheckTimeout extends Error {
  constructor(ms: number) {
    super(`no answer within ${ms} ms`);
    this.name = 'CheckTimeout';
  }
}
