import { Module } from '@nestjs/common';
import { AppConfig } from '../../shared/config/app-config';
import {
  DUMMY_SCALE_ADAPTER_OPTIONS,
  DummyScaleAdapter,
  DummyScaleAdapterOptions,
} from './dummy-scale.adapter';
import { SCALE_GATEWAY } from './scale.gateway';

/**
 * Binds SCALE_GATEWAY → DummyScaleAdapter (training build).
 * A real scale integration replaces only the `useExisting` binding below.
 */
@Module({
  providers: [
    {
      provide: DUMMY_SCALE_ADAPTER_OPTIONS,
      inject: [AppConfig],
      useFactory: (config: AppConfig): DummyScaleAdapterOptions => ({
        baseUrl: config.scaleBaseUrl,
        timeoutMs: config.scaleTimeoutMs,
      }),
    },
    DummyScaleAdapter,
    { provide: SCALE_GATEWAY, useExisting: DummyScaleAdapter },
  ],
  exports: [SCALE_GATEWAY],
})
export class ScaleGatewayModule {}
