/**
 * Stable, UPPER_SNAKE error codes and their HTTP status (api-conventions).
 * Clients and tests assert on `code`. Later bolts only add rows to this table.
 */
export const ERROR_HTTP_STATUS = {
  VALIDATION_FAILED: 400,
  NOT_FOUND: 404,
  BATCH_NOT_FOUND: 404,
  BATCH_NOT_RELEASED: 409,
  BATCH_ALREADY_WEIGHED: 409,
  IDEMPOTENCY_CONFLICT: 409,
  SCALE_NOT_FOUND: 404,
  OPERATOR_NOT_FOUND: 404,
  SESSION_NOT_FOUND: 404,
  SESSION_NOT_ACTIVE: 409,
  COMPONENT_NOT_FOUND: 404,
  ALREADY_CONFIRMED: 409,
  OUT_OF_SEQUENCE: 409,
  CONTAINER_MISSING: 409,
  IDENTITY_NOT_VERIFIED: 409,
  OVERRIDE_NOT_APPLICABLE: 409,
  INVALID_SUPERVISOR_PIN: 403,
  BATCH_INCOMPLETE: 409,
  SESSION_NOT_COMPLETE: 409,
  NO_SUITABLE_SCALE: 422,
  OUT_OF_TOLERANCE: 422,
  OUT_OF_RANGE: 422,
  INTERNAL_ERROR: 500,
  ORGATEX_UNAVAILABLE: 503,
  SCALE_UNAVAILABLE: 503,
  SCANNER_UNAVAILABLE: 503,
  PRINTER_UNAVAILABLE: 503,
} as const satisfies Record<string, number>;

export type ErrorCode = keyof typeof ERROR_HTTP_STATUS;

export type ErrorDetails = Record<string, unknown>;

/** An expected, business-meaningful failure. Mapped to `{ error: { code, message, details } }`. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: ErrorDetails = {},
  ) {
    super(message);
    this.name = 'DomainError';
  }

  get httpStatus(): number {
    return ERROR_HTTP_STATUS[this.code];
  }
}
