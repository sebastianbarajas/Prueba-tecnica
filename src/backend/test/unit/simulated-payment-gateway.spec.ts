import {
  type PaymentCharge,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { SimulatedPaymentGateway } from '../../src/payments/simulated-payment-gateway';

const charge: PaymentCharge = {
  amountCents: 130_000,
  currency: 'MXN',
  reference: 'purchase-1',
  idempotencyKey: 'idem-1',
  paymentToken: 'tok_simulated',
};

describe('pasarela de pago simulada', () => {
  const originalMode = process.env.PAYMENT_SIMULATION_MODE;

  function gateway(): PaymentGateway {
    return new SimulatedPaymentGateway();
  }

  afterEach(() => {
    if (originalMode === undefined) {
      delete process.env.PAYMENT_SIMULATION_MODE;
    } else {
      process.env.PAYMENT_SIMULATION_MODE = originalMode;
    }
  });

  it('RF-45: aprueba por defecto', async () => {
    delete process.env.PAYMENT_SIMULATION_MODE;
    await expect(gateway().charge(charge)).resolves.toBe('APPROVED');

    process.env.PAYMENT_SIMULATION_MODE = 'approve';
    await expect(gateway().charge(charge)).resolves.toBe('APPROVED');
  });

  it('RF-44: rechaza en modo decline', async () => {
    process.env.PAYMENT_SIMULATION_MODE = 'decline';

    await expect(gateway().charge(charge)).resolves.toBe('DECLINED');
  });

  it('RF-59: lanza error en modo fail', async () => {
    process.env.PAYMENT_SIMULATION_MODE = 'fail';

    await expect(gateway().charge(charge)).rejects.toThrow();
  });
});
