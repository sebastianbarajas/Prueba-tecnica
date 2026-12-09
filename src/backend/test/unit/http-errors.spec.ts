import 'reflect-metadata';
import { ArgumentsHost, ConsoleLogger, Logger } from '@nestjs/common';
import { IsNotEmpty } from 'class-validator';
import { DomainError } from '../../src/common/domain-error';
import { HttpExceptionFilter } from '../../src/common/http-exception.filter';
import { createValidationPipe } from '../../src/common/validation-pipe';

class NameBody {
  @IsNotEmpty()
  name!: string;
}

function captureResponse(): {
  host: ArgumentsHost;
  status: jest.Mock;
  json: jest.Mock;
} {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status, json }),
      getRequest: () => ({}),
    }),
  } as ArgumentsHost;
  return { host, status, json };
}

describe('errores de dominio', () => {
  const filter = new HttpExceptionFilter();

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  afterAll(() => {
    Logger.overrideLogger(new ConsoleLogger());
  });

  it('RF-35: un error inesperado responde 500 INTERNAL_ERROR sin trazas', () => {
    const { host, status, json } = captureResponse();

    filter.catch(new Error('SECRET_STACK_TOKEN'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Ocurrió un error interno.',
      },
    });
    expect(JSON.stringify(json.mock.calls)).not.toContain('SECRET_STACK_TOKEN');
    expect(JSON.stringify(json.mock.calls)).not.toContain('stack');
  });

  it('RF-35: un error de dominio responde con el cuerpo uniforme', () => {
    const { host, status, json } = captureResponse();

    filter.catch(new DomainError('INSUFFICIENT_CAPACITY'), host);

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'INSUFFICIENT_CAPACITY',
        message: 'No hay cupo suficiente.',
      },
    });
    expect(JSON.stringify(json.mock.calls)).not.toContain('stack');
  });

  it('RF-2: la validación global responde 400 VALIDATION_ERROR con mensaje en español', async () => {
    const pipe = createValidationPipe();
    let thrown: unknown;
    try {
      await pipe.transform({ name: '' }, { type: 'body', metatype: NameBody });
    } catch (error: unknown) {
      thrown = error;
    }

    const { host, status, json } = captureResponse();
    filter.catch(thrown, host);

    expect(thrown).toBeInstanceOf(DomainError);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos son inválidos.',
        details: [{ field: 'name', message: 'no debe estar vacío' }],
      },
    });
    expect(JSON.stringify(json.mock.calls)).not.toContain('should not');
    expect(JSON.stringify(json.mock.calls)).not.toContain('stack');
  });
});
