import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DynamicModule, Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AppConfigModule } from './shared/config/config.module';
import { PrismaModule } from './shared/prisma/prisma.module';
import { DummyOrgatexModule } from './modules/dummy-orgatex/dummy-orgatex.module';
import { OrgatexGatewayModule } from './modules/orgatex-gateway/orgatex-gateway.module';
import { TrainingSimModule } from './modules/training-sim/training-sim.module';

/** Built UI (`npm run build`), served by NestJS next to /api. Absent in dev (Vite serves it). */
export const CLIENT_DIST = join(__dirname, '..', '..', 'client', 'dist');

function clientStaticModule(): DynamicModule[] {
  if (!existsSync(join(CLIENT_DIST, 'index.html'))) return [];
  return [ServeStaticModule.forRoot({ rootPath: CLIENT_DIST, exclude: ['/api/{*path}'] })];
}

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    // Training substitutes for external systems (dummy layer) and the training-only controls.
    TrainingSimModule,
    DummyOrgatexModule,
    // WeighingMS gateways (ports + adapter bindings).
    OrgatexGatewayModule,
    ...clientStaticModule(),
  ],
})
export class AppModule {}
