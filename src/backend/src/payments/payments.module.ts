import { DynamicModule, Global, Module } from '@nestjs/common';
import { PAYMENT_GATEWAY, type PaymentGateway } from './payment-gateway';
import { SimulatedPaymentGateway } from './simulated-payment-gateway';

@Global()
@Module({})
export class PaymentsModule {
  static register(paymentGateway?: PaymentGateway): DynamicModule {
    return {
      module: PaymentsModule,
      global: true,
      providers: [
        paymentGateway
          ? { provide: PAYMENT_GATEWAY, useValue: paymentGateway }
          : { provide: PAYMENT_GATEWAY, useClass: SimulatedPaymentGateway },
      ],
      exports: [PAYMENT_GATEWAY],
    };
  }
}
