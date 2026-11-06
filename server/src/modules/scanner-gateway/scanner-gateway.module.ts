import { Module } from '@nestjs/common';
import { AppConfig } from '../../shared/config/app-config';
import {
  DUMMY_SCANNER_ADAPTER_OPTIONS,
  DummyScannerAdapter,
  DummyScannerAdapterOptions,
} from './dummy-scanner.adapter';
import { SCANNER_GATEWAY } from './scanner.gateway';

/**
 * Binds SCANNER_GATEWAY → DummyScannerAdapter (training build).
 * A real scanner integration replaces only the `useExisting` binding below.
 */
@Module({
  providers: [
    {
      provide: DUMMY_SCANNER_ADAPTER_OPTIONS,
      inject: [AppConfig],
      useFactory: (config: AppConfig): DummyScannerAdapterOptions => ({
        baseUrl: config.scannerBaseUrl,
        timeoutMs: config.scannerTimeoutMs,
      }),
    },
    DummyScannerAdapter,
    { provide: SCANNER_GATEWAY, useExisting: DummyScannerAdapter },
  ],
  exports: [SCANNER_GATEWAY],
})
export class ScannerGatewayModule {}
