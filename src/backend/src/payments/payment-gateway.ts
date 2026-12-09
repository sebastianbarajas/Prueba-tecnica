export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface PaymentCharge {
  amountCents: number;
  currency: string;
  reference: string;
  idempotencyKey: string;
  paymentToken: string;
}

export type PaymentChargeResult = 'APPROVED' | 'DECLINED';

export interface PaymentGateway {
  charge(input: PaymentCharge): Promise<PaymentChargeResult>;
}
