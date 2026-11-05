import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { AppConfig } from './shared/config/app-config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  const config = app.get(AppConfig);
  await app.listen(config.port);
  Logger.log(`WeighingMS listening on http://localhost:${config.port}/api`, 'Bootstrap');
  Logger.log(`Swagger at http://localhost:${config.port}/api/docs`, 'Bootstrap');
}

void bootstrap();
