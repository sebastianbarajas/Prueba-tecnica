import { DynamicModule, Module, Type } from '@nestjs/common';
import { AppController } from './app.controller';
import { CatalogModule } from './catalog/catalog.module';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './payments/payment-gateway';
import { SimulatedPaymentGateway } from './payments/simulated-payment-gateway';
import { PrismaModule } from './prisma/prisma.module';

export interface AppModuleOptions {
  paymentGateway?: PaymentGateway;
  controllers?: Type<unknown>[];
}

@Module({
  imports: [PrismaModule, CatalogModule],
  controllers: [AppController],
})
export class AppModule {
  static register(options: AppModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      ...(options.controllers ? { controllers: options.controllers } : {}),
      providers: [
        options.paymentGateway
          ? { provide: PAYMENT_GATEWAY, useValue: options.paymentGateway }
          : { provide: PAYMENT_GATEWAY, useClass: SimulatedPaymentGateway },
      ],
    };
  }
}
