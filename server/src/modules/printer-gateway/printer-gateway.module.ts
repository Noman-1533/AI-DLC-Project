import { Module } from '@nestjs/common';
import { AppConfig } from '../../shared/config/app-config';
import {
  DUMMY_PRINTER_ADAPTER_OPTIONS,
  DummyPrinterAdapter,
  DummyPrinterAdapterOptions,
} from './dummy-printer.adapter';
import { PRINTER_GATEWAY } from './printer.gateway';

/**
 * Binds PRINTER_GATEWAY → DummyPrinterAdapter (training build).
 * A real printer integration replaces only the `useExisting` binding below.
 */
@Module({
  providers: [
    {
      provide: DUMMY_PRINTER_ADAPTER_OPTIONS,
      inject: [AppConfig],
      useFactory: (config: AppConfig): DummyPrinterAdapterOptions => ({
        baseUrl: config.printerBaseUrl,
        timeoutMs: config.printerTimeoutMs,
      }),
    },
    DummyPrinterAdapter,
    { provide: PRINTER_GATEWAY, useExisting: DummyPrinterAdapter },
  ],
  exports: [PRINTER_GATEWAY],
})
export class PrinterGatewayModule {}
