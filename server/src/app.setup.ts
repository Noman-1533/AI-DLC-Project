import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpExceptionFilter } from './shared/errors/http-exception.filter';
import { createValidationPipe } from './shared/errors/validation';

export const API_PREFIX = 'api';

/** Shared by main.ts and the API tests so both run the exact same pipeline. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('WeighingMS API')
      .setDescription(
        'WeighingMS station API and the training Dummy OrgaTEX contract (WB-16). ' +
          'Dummy endpoints are training substitutes; no claim about the real OrgaTEX (A-01).',
      )
      .setVersion('0.1.0')
      .build(),
  );
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, document, {
    jsonDocumentUrl: `${API_PREFIX}/docs-json`,
  });
}
