import { Injectable } from '@nestjs/common';
import {
  type PaymentCharge,
  type PaymentChargeResult,
  type PaymentGateway,
} from './payment-gateway';

@Injectable()
export class SimulatedPaymentGateway implements PaymentGateway {
  async charge(input: PaymentCharge): Promise<PaymentChargeResult> {
    // The mode is global configuration; the charge payload is not used.
    void input;

    const mode = process.env.PAYMENT_SIMULATION_MODE || 'approve';

    if (mode === 'decline') {
      return 'DECLINED';
    }

    if (mode === 'fail') {
      throw new Error('El proveedor de pago simulado falló.');
    }

    return 'APPROVED';
  }
}
