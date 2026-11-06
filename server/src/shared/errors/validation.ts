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
        fields: flattenErrors(errors),
      }),
  });
}

/** Nested DTO errors (e.g. `lines.2.actualMg`) are reported with their full property path. */
function flattenErrors(
  errors: ValidationError[],
  parent = '',
): { field: string; constraints: string[] }[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = e.constraints ? [{ field, constraints: Object.values(e.constraints) }] : [];
    return [...own, ...flattenErrors(e.children ?? [], field)];
  });
}
