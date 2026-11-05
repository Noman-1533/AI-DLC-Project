import { Module } from '@nestjs/common';
import { AppConfig } from '../../shared/config/app-config';
import {
  DUMMY_ORGATEX_ADAPTER_OPTIONS,
  DummyOrgatexAdapter,
  DummyOrgatexAdapterOptions,
} from './dummy-orgatex.adapter';
import { ORGATEX_GATEWAY } from './orgatex.gateway';

/**
 * Binds ORGATEX_GATEWAY → DummyOrgatexAdapter (training build).
 * A real OrgaTEX integration replaces only the `useExisting` binding below.
 */
@Module({
  providers: [
    {
      provide: DUMMY_ORGATEX_ADAPTER_OPTIONS,
      inject: [AppConfig],
      useFactory: (config: AppConfig): DummyOrgatexAdapterOptions => ({
        baseUrl: config.orgatexBaseUrl,
        timeoutMs: config.orgatexTimeoutMs,
      }),
    },
    DummyOrgatexAdapter,
    { provide: ORGATEX_GATEWAY, useExisting: DummyOrgatexAdapter },
  ],
  exports: [ORGATEX_GATEWAY],
})
export class OrgatexGatewayModule {}
