import 'reflect-metadata';
import { Body, Controller, Get, INestApplication, Post } from '@nestjs/common';
import { IsNotEmpty } from 'class-validator';
import request from 'supertest';
import { createTestApp } from '../create-test-app';

class ProbeBody {
  @IsNotEmpty()
  name!: string;
}

@Controller('probe')
class ProbeController {
  @Get('boom')
  boom(): never {
    throw new Error('SECRET_STACK_TOKEN');
  }

  @Post()
  create(@Body() body: ProbeBody): { name: string } {
    return { name: body.name };
  }
}

describe('errores HTTP', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController] });
  });

  afterAll(async () => {
    await app.close();
  });

  it('RF-35: un error inesperado responde 500 INTERNAL_ERROR sin trazas', async () => {
    const response = await request(app.getHttpServer()).get('/api/probe/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Ocurrió un error interno.',
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('SECRET_STACK_TOKEN');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });

  it('RF-35: una ruta inexistente responde con el cuerpo uniforme', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/ruta-inexistente',
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'No se encontró el recurso.',
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });

  it('RF-2: la validación global responde 400 VALIDATION_ERROR con mensaje en español', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/probe')
      .send({ name: '' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos son inválidos.',
        details: [{ field: 'name', message: 'no debe estar vacío' }],
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('should not');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });
});
