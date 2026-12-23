import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DynamicModule, Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ClockModule } from './shared/clock/clock.module';
import { AppConfigModule } from './shared/config/config.module';
import { PrismaModule } from './shared/prisma/prisma.module';
import { BatchesModule } from './modules/batches/batches.module';
import { DummyDevicesModule } from './modules/dummy-devices/dummy-devices.module';
import { DummyOrgatexModule } from './modules/dummy-orgatex/dummy-orgatex.module';
import { DummyPrinterModule } from './modules/dummy-printer/dummy-printer.module';
import { OrgatexGatewayModule } from './modules/orgatex-gateway/orgatex-gateway.module';
import { PrinterGatewayModule } from './modules/printer-gateway/printer-gateway.module';
import { ScaleGatewayModule } from './modules/scale-gateway/scale-gateway.module';
import { ScannerGatewayModule } from './modules/scanner-gateway/scanner-gateway.module';
import { TrainingSimModule } from './modules/training-sim/training-sim.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { WeighingModule } from './modules/weighing/weighing.module';

/** Built UI (`npm run build`), served by NestJS next to /api. Absent in dev (Vite serves it). */
export const CLIENT_DIST = join(__dirname, '..', '..', 'client', 'dist');

function clientStaticModule(): DynamicModule[] {
  if (!existsSync(join(CLIENT_DIST, 'index.html'))) return [];
  return [ServeStaticModule.forRoot({ rootPath: CLIENT_DIST, exclude: ['/api/{*path}'] })];
}

@Module({
  imports: [
    AppConfigModule,
    ClockModule,
    PrismaModule,
    // Training substitutes for external systems (dummy layer) and the training-only controls.
    TrainingSimModule,
    DummyOrgatexModule,
    DummyDevicesModule,
    DummyPrinterModule,
    // WeighingMS gateways (ports + adapter bindings).
    OrgatexGatewayModule,
    ScaleGatewayModule,
    ScannerGatewayModule,
    PrinterGatewayModule,
    // WeighingMS features (one module per unit).
    BatchesModule,
    WeighingModule,
    TicketsModule,
    ...clientStaticModule(),
  ],
})
export class AppModule {}
