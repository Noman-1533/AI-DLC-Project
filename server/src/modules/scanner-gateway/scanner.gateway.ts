/**
 * SCANNER_GATEWAY (story 004, SC-1): how WeighingMS learns the scanner's status for the status
 * strip. Scanned codes do NOT pass through here: a keyboard-wedge scanner types them into the
 * page (IR-15, system context B4). A real scanner integration replaces only the adapter (A-10).
 */
export interface ScannerStatus {
  online: boolean;
  lastScan: { code: string; scannedAt: string } | null;
}

export interface ScannerGateway {
  /** Raises SCANNER_UNAVAILABLE when the scanner service cannot be reached. */
  getStatus(): Promise<ScannerStatus>;
}

export const SCANNER_GATEWAY = Symbol('SCANNER_GATEWAY');
