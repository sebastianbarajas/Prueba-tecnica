import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const paymentGateway: PaymentGateway = {
  charge: () => Promise.resolve('APPROVED'),
};

describe('entorno de integración', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    await app.close();
  });

  it('la aplicación responde contra tickets_test', async () => {
    const response = await request(app.getHttpServer()).get('/api');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });

    const rows = await app.get(PrismaService).$queryRaw<
      Array<{ current_database: string }>
    >`SELECT current_database() AS current_database`;

    expect(rows).toEqual([{ current_database: 'tickets_test' }]);
  });

  it('la fábrica sustituye el proveedor de pago', () => {
    expect(app.get(PAYMENT_GATEWAY)).toBe(paymentGateway);
  });
});
