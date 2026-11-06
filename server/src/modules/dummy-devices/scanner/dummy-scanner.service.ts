import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock';
import { DomainError } from '../../../shared/errors/domain-error';
import {
  ScanListDto,
  ScannerFaultStateDto,
  ScannerStatusDto,
  ScanRecordDto,
  ScanResultDto,
} from './dto/scanner.dto';

/**
 * Dummy Scanner (DB-3): a keyboard-wedge scanner's server-side stand-in. A real wedge scanner
 * types into the page, so scanned codes never pass through WeighingMS's server. This dummy only
 * holds the status the strip shows, the training fault switch, and a log of injected scans for
 * evidence. In-memory; cleared by the training reset.
 */
@Injectable()
export class DummyScannerService {
  private offline = false;
  private scans: ScanRecordDto[] = [];

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  getStatus(): ScannerStatusDto {
    return { online: !this.offline, lastScan: this.scans.at(-1) ?? null };
  }

  /** TRAINING ONLY: record a scan and return the keystrokes the page receives (code + Enter). */
  scan(code: string): ScanResultDto {
    if (this.offline) {
      throw new DomainError('SCANNER_UNAVAILABLE', 'Scanner is unavailable', { reason: 'offline' });
    }
    const record = { code, scannedAt: new Date(this.clock.now()).toISOString() };
    this.scans.push(record);
    return { ...record, delivery: 'keyboard-wedge', keystrokes: `${code}\n` };
  }

  listScans(): ScanListDto {
    return { items: [...this.scans] };
  }

  getFault(): ScannerFaultStateDto {
    return { offline: this.offline };
  }

  setFault(offline: boolean): ScannerFaultStateDto {
    this.offline = offline;
    return this.getFault();
  }

  /** Training reset: online, no scans. */
  reset(): void {
    this.offline = false;
    this.scans = [];
  }
}
