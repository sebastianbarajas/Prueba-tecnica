import { ERROR_CATALOG, type ErrorCode } from './error-catalog';

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, details?: unknown) {
    const entry = ERROR_CATALOG[code];
    super(entry.message);
    this.name = 'DomainError';
    this.code = code;
    this.statusCode = entry.statusCode;
    if (details !== undefined) {
      this.details = details;
    }
  }
}
