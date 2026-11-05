import {
  BadRequestException,
  Logger,
  MethodNotAllowedException,
  NotFoundException,
} from '@nestjs/common';
import { DomainError } from './domain-error';
import { HttpExceptionFilter } from './http-exception.filter';
import { createValidationPipe } from './validation';

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  beforeAll(() => Logger.overrideLogger(false));

  it('maps a DomainError to its table status and the standard body', () => {
    const result = filter.toErrorResponse(
      new DomainError('BATCH_NOT_FOUND', 'Batch B-1 not found', { batchId: 'B-1' }),
    );
    expect(result).toEqual({
      status: 404,
      body: {
        error: {
          code: 'BATCH_NOT_FOUND',
          message: 'Batch B-1 not found',
          details: { batchId: 'B-1' },
        },
      },
    });
  });

  it('maps ORGATEX_UNAVAILABLE to 503', () => {
    const result = filter.toErrorResponse(new DomainError('ORGATEX_UNAVAILABLE', 'down'));
    expect(result.status).toBe(503);
    expect(result.body.error.details).toEqual({});
  });

  it('maps a framework 400 to VALIDATION_FAILED and 404 to NOT_FOUND', () => {
    expect(filter.toErrorResponse(new BadRequestException('bad')).body.error.code).toBe(
      'VALIDATION_FAILED',
    );
    expect(filter.toErrorResponse(new NotFoundException()).body.error.code).toBe('NOT_FOUND');
  });

  it('keeps the status of other HTTP exceptions with code HTTP_ERROR', () => {
    const result = filter.toErrorResponse(new MethodNotAllowedException());
    expect(result.status).toBe(405);
    expect(result.body.error.code).toBe('HTTP_ERROR');
  });

  it('turns an unexpected error into 500 INTERNAL_ERROR without leaking internals', () => {
    const result = filter.toErrorResponse(new Error('connection string postgres://secret'));
    expect(result).toEqual({
      status: 500,
      body: { error: { code: 'INTERNAL_ERROR', message: 'Internal server error', details: {} } },
    });
  });

  it('writes the mapped status and body to the HTTP response', () => {
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) };

    filter.catch(new DomainError('VALIDATION_FAILED', 'nope'), host as never);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: { code: 'VALIDATION_FAILED', message: 'nope', details: {} },
    });
  });
});

describe('createValidationPipe', () => {
  it('produces a VALIDATION_FAILED DomainError listing the failing fields', () => {
    const pipe = createValidationPipe();
    const factory = (pipe as unknown as { exceptionFactory: (e: unknown[]) => DomainError })
      .exceptionFactory;
    const error = factory([{ property: 'stationId', constraints: { matches: 'bad id' } }]);
    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details).toEqual({ fields: [{ field: 'stationId', constraints: ['bad id'] }] });
  });
});
