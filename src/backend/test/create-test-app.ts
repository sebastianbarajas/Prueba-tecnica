import 'reflect-metadata';
import { INestApplication, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { configureHttp } from '../src/common/configure-http';
import { AppModule } from '../src/app.module';
import { PaymentGateway } from '../src/payments/payment-gateway';

export interface CreateTestAppOptions {
  paymentGateway?: PaymentGateway;
  controllers?: Type<unknown>[];
}

export async function createTestApp(
  options: CreateTestAppOptions = {},
): Promise<INestApplication> {
  const app = await NestFactory.create(
    AppModule.register({
      paymentGateway: options.paymentGateway,
      controllers: options.controllers,
    }),
    { logger: false },
  );
  configureHttp(app);
  await app.init();
  return app;
}
