import { ValidationError, ValidationPipe } from '@nestjs/common';
import { DomainError } from './domain-error';

/** Global request validation: unknown properties are rejected; failures → 400 VALIDATION_FAILED. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors: ValidationError[]) =>
      new DomainError('VALIDATION_FAILED', 'Request validation failed', {
        fields: errors.map((e) => ({
          field: e.property,
          constraints: Object.values(e.constraints ?? {}),
        })),
      }),
  });
}
