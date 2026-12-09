import { DynamicModule, Module, Type } from '@nestjs/common';
import { AppController } from './app.controller';
import { CatalogModule } from './catalog/catalog.module';
import { type PaymentGateway } from './payments/payment-gateway';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { PurchasesModule } from './purchases/purchases.module';

export interface AppModuleOptions {
  paymentGateway?: PaymentGateway;
  controllers?: Type<unknown>[];
}

@Module({
  imports: [PrismaModule, CatalogModule, PurchasesModule],
  controllers: [AppController],
})
export class AppModule {
  static register(options: AppModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [PaymentsModule.register(options.paymentGateway)],
      ...(options.controllers ? { controllers: options.controllers } : {}),
    };
  }
}
