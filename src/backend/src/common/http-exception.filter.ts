import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { DomainError } from './domain-error';
import { ERROR_CATALOG, type ErrorCode } from './error-catalog';

interface ErrorPayload {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

interface HttpResponse {
  status(code: number): HttpResponse;
  json(body: unknown): void;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<HttpResponse>();
    const { statusCode, error } = this.toResponse(exception);
    response.status(statusCode).json({ error });
  }

  private toResponse(exception: unknown): {
    statusCode: number;
    error: ErrorPayload;
  } {
    if (exception instanceof DomainError) {
      return {
        statusCode: exception.statusCode,
        error: this.payload(
          exception.code,
          exception.message,
          exception.details,
        ),
      };
    }

    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }

    this.logger.error(
      exception instanceof Error ? exception.stack : 'Error inesperado',
    );
    return {
      statusCode: ERROR_CATALOG.INTERNAL_ERROR.statusCode,
      error: this.payload(
        'INTERNAL_ERROR',
        ERROR_CATALOG.INTERNAL_ERROR.message,
      ),
    };
  }

  private fromHttpException(exception: HttpException): {
    statusCode: number;
    error: ErrorPayload;
  } {
    const status = exception.getStatus();
    if (status === 400) {
      return {
        statusCode: 400,
        error: this.payload(
          'VALIDATION_ERROR',
          ERROR_CATALOG.VALIDATION_ERROR.message,
        ),
      };
    }
    if (status === 404) {
      return {
        statusCode: 404,
        error: this.payload('NOT_FOUND', ERROR_CATALOG.NOT_FOUND.message),
      };
    }

    this.logger.error(exception.message);
    return {
      statusCode: status >= 500 ? 500 : status,
      error: this.payload(
        'INTERNAL_ERROR',
        ERROR_CATALOG.INTERNAL_ERROR.message,
      ),
    };
  }

  private payload(
    code: ErrorCode,
    message: string,
    details?: unknown,
  ): ErrorPayload {
    if (details === undefined) {
      return { code, message };
    }
    return { code, message, details };
  }
}
