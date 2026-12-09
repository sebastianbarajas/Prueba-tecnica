import {
  type ExecutionContext,
  Injectable,
  type PipeTransform,
  createParamDecorator,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { Matches, validateSync } from 'class-validator';
import type { IncomingHttpHeaders } from 'node:http';
import { DomainError } from '../common/domain-error';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

class IdempotencyKeyDto {
  @Matches(IDEMPOTENCY_KEY_PATTERN)
  value!: string;
}

export const IdempotencyKey = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): unknown => {
    const request = ctx.switchToHttp().getRequest<{
      headers: IncomingHttpHeaders;
    }>();
    return request.headers['idempotency-key'];
  },
);

@Injectable()
export class ParseIdempotencyKeyPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    if (typeof value !== 'string' || value.length === 0) {
      throw new DomainError('VALIDATION_ERROR', [
        { field: 'Idempotency-Key', message: 'es obligatorio' },
      ]);
    }

    const errors = validateSync(plainToInstance(IdempotencyKeyDto, { value }));
    if (errors.length > 0) {
      throw new DomainError('VALIDATION_ERROR', [
        {
          field: 'Idempotency-Key',
          message: 'tiene un formato inválido',
        },
      ]);
    }

    return value;
  }
}

export const idempotencyKeyPipe = new ParseIdempotencyKeyPipe();
