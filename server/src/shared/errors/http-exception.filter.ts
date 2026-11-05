import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { DomainError, ErrorCode, ErrorDetails } from './domain-error';

export interface ErrorBody {
  error: { code: string; message: string; details: ErrorDetails };
}

/**
 * Global filter: every error leaves the API as `{ error: { code, message, details } }`.
 * Unexpected errors become 500 INTERNAL_ERROR without leaking internals (they are logged).
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toErrorResponse(exception);
    response.status(status).json(body);
  }

  toErrorResponse(exception: unknown): { status: number; body: ErrorBody } {
    if (exception instanceof DomainError) {
      return {
        status: exception.httpStatus,
        body: errorBody(exception.code, exception.message, exception.details),
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code: ErrorCode | 'HTTP_ERROR' =
        status === 400 ? 'VALIDATION_FAILED' : status === 404 ? 'NOT_FOUND' : 'HTTP_ERROR';
      return { status, body: errorBody(code, exception.message, {}) };
    }

    this.logger.error(
      'Unhandled error',
      exception instanceof Error ? exception.stack : String(exception),
    );
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: errorBody('INTERNAL_ERROR', 'Internal server error', {}),
    };
  }
}

function errorBody(code: string, message: string, details: ErrorDetails): ErrorBody {
  return { error: { code, message, details } };
}
