import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../create-test-app';

const PURCHASE_ROUTES = ['/api/web/purchases', '/api/pos/purchases'] as const;
const IDEMPOTENCY_KEY = 'idem-key1';
const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const TICKET_TYPE_ID = '22222222-2222-4222-8222-222222222222';

interface PurchaseBody {
  tripId: string;
  contact: { name: string; email: string };
  items: {
    ticketTypeId: string;
    quantity: number;
    passengerNames: string[];
  }[];
  payment: { token?: string };
}

describe('validación de la compra', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('RF-18: contacto inválido → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    body.contact.email = 'no-es-correo';

    await expectRejection(app, body, [
      { field: 'contact.email', message: 'debe ser un correo válido' },
    ]);
  });

  it('RF-19: pasajeros no coinciden con la cantidad → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    body.items[0].quantity = 2;

    await expectRejection(app, body, [
      {
        field: 'items.0.passengerNames',
        message: 'debe incluir un nombre por boleto',
      },
    ]);
  });

  it('RF-20: cantidad no entera → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    body.items[0].quantity = 1.5;

    await expectRejection(app, body, [
      { field: 'items.0.quantity', message: 'debe ser un entero' },
    ]);
  });

  it('RF-63: total de boletos en cero → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    body.items[0].quantity = 0;
    body.items[0].passengerNames = [];

    await expectRejection(app, body, [
      { field: 'items', message: 'debe solicitar al menos un boleto' },
    ]);
  });

  it('RF-64: tipo de boleto repetido → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    body.items.push({
      ticketTypeId: TICKET_TYPE_ID,
      quantity: 1,
      passengerNames: ['Luis Pérez'],
    });

    await expectRejection(app, body, [
      { field: 'items', message: 'no debe repetir un tipo de boleto' },
    ]);
  });

  it('RF-65: solo espacios cuenta como vacío → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    body.contact.name = '   ';
    body.contact.email = '   ';

    await expectRejection(app, body, [
      { field: 'contact.name', message: 'no debe estar vacío' },
      { field: 'contact.email', message: 'no debe estar vacío' },
    ]);
  });

  it('RF-66: nombre que excede 100 caracteres → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    body.contact.name = 'A'.repeat(101);

    await expectRejection(app, body, [
      {
        field: 'contact.name',
        message: 'no debe exceder 100 caracteres',
      },
    ]);
  });

  it('RF-28: sin clave de idempotencia → 400 en web y punto de venta', async () => {
    await expectRejection(
      app,
      validPurchase(),
      [{ field: 'Idempotency-Key', message: 'es obligatorio' }],
      { idempotencyKey: null },
    );
  });

  it('RF-28: clave con formato inválido → 400 en web y punto de venta', async () => {
    await expectRejection(
      app,
      validPurchase(),
      [{ field: 'Idempotency-Key', message: 'tiene un formato inválido' }],
      { idempotencyKey: 'abc' },
    );
  });

  it('RF-36: sin token de pago → 400 en web y punto de venta', async () => {
    const body = validPurchase();
    delete body.payment.token;

    await expectRejection(app, body, [
      { field: 'payment.token', message: 'es obligatorio' },
    ]);
  });
});

function validPurchase(): PurchaseBody {
  return {
    tripId: TRIP_ID,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: [
      {
        ticketTypeId: TICKET_TYPE_ID,
        quantity: 1,
        passengerNames: ['Ana López'],
      },
    ],
    payment: { token: 'tok_simulated' },
  };
}

async function expectRejection(
  app: INestApplication,
  body: PurchaseBody,
  details: { field: string; message: string }[],
  options: { idempotencyKey: string | null } = {
    idempotencyKey: IDEMPOTENCY_KEY,
  },
): Promise<void> {
  for (const route of PURCHASE_ROUTES) {
    const call = request(app.getHttpServer()).post(route).send(body);
    if (options.idempotencyKey !== null) {
      call.set('Idempotency-Key', options.idempotencyKey);
    }

    const response = await call;

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos son inválidos.',
        details,
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('stack');
    expect(JSON.stringify(response.body)).not.toContain('should not');
  }
}
