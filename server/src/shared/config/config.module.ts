import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppConfig, validateEnv } from './app-config';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      // cwd is `server/` (npm workspace) or the repo root; variables already set win.
      envFilePath: ['.env', '../.env'],
      validate: validateEnv,
    }),
  ],
  providers: [AppConfig],
  exports: [AppConfig],
})
export class AppConfigModule {}
