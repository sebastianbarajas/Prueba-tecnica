import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import { type PaymentGateway } from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const MERIDA_ZONE = 'America/Merida';
const MERIDA_OFFSET = '-06:00';
const GENERAL_PRICE_CENTS = 65_000;
const PAYMENT_TOKEN = 'tok_simulated';
const OTHER_TOKEN = 'tok_other_payment';
const FOLIO_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const CONFIRMED_KEY = 'retry-same-web01';
const REJECTED_KEY = 'retry-rejected01';
const PASSENGER_KEY = 'reuse-passenger1';
const TOKEN_KEY = 'reuse-token-0001';
const SHARED_KEY = 'shared-channel1';

const prisma = new PrismaClient();

interface PurchaseBody {
  tripId: string;
  contact: { name: string; email: string };
  items: {
    ticketTypeId: string;
    quantity: number;
    passengerNames: string[];
  }[];
  payment: { token: string };
}

describe('idempotencia de la compra', () => {
  let app: INestApplication;
  let trip: Trip;
  let general: TicketType;
  const charges: string[] = [];

  const paymentGateway: PaymentGateway = {
    charge: (input) => {
      charges.push(input.idempotencyKey);
      if (input.idempotencyKey === REJECTED_KEY) {
        return Promise.resolve('DECLINED');
      }
      return Promise.resolve('APPROVED');
    },
  };

  beforeAll(async () => {
    const originDay = addCalendarDays(localDate(new Date(), MERIDA_ZONE), 5);
    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: MERIDA_ZONE },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    const created = await prisma.trip.create({
      data: {
        originId: merida.id,
        destinationId: cancun.id,
        departureAt: new Date(`${originDay}T08:30:00${MERIDA_OFFSET}`),
        ticketTypes: {
          create: [
            {
              name: 'General',
              priceCents: GENERAL_PRICE_CENTS,
              capacity: 20,
              available: 20,
            },
          ],
        },
      },
      include: { ticketTypes: true },
    });
    const ticketType = created.ticketTypes[0];
    if (!ticketType) {
      throw new Error('missing ticket type General');
    }
    trip = created;
    general = ticketType;
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-29: reintento igual devuelve la original sin cobrar ni descontar', async () => {
    const availableBefore = await availableOf(general.id);
    const body = purchase(trip.id, general.id, 'Ana López', PAYMENT_TOKEN);

    const first = await postPurchase(
      app,
      '/api/web/purchases',
      body,
      CONFIRMED_KEY,
    );

    expect(first.status).toBe(201);
    expect(first.body.status).toBe('CONFIRMED');
    expect(first.body.folio).toEqual(expect.stringMatching(FOLIO_PATTERN));
    expect(await availableOf(general.id)).toBe(availableBefore - 1);

    const retry = await postPurchase(
      app,
      '/api/web/purchases',
      body,
      CONFIRMED_KEY,
    );

    expect(retry.status).toBe(201);
    expect(retry.body).toEqual(first.body);
    expect(chargesFor(charges, CONFIRMED_KEY)).toBe(1);
    expect(await availableOf(general.id)).toBe(availableBefore - 1);
    expect(
      await prisma.purchase.count({ where: { idempotencyKey: CONFIRMED_KEY } }),
    ).toBe(1);

    const availableAfterConfirmed = await availableOf(general.id);
    const rejectedBody = purchase(
      trip.id,
      general.id,
      'Luis Pérez',
      PAYMENT_TOKEN,
    );
    const rejected = await postPurchase(
      app,
      '/api/web/purchases',
      rejectedBody,
      REJECTED_KEY,
    );

    expect(rejected.status).toBe(201);
    expect(rejected.body.status).toBe('REJECTED');
    expect(rejected.body).not.toHaveProperty('tickets');
    expect(await availableOf(general.id)).toBe(availableAfterConfirmed);

    const rejectedRetry = await postPurchase(
      app,
      '/api/web/purchases',
      rejectedBody,
      REJECTED_KEY,
    );

    expect(rejectedRetry.status).toBe(201);
    expect(rejectedRetry.body).toEqual(rejected.body);
    expect(chargesFor(charges, REJECTED_KEY)).toBe(1);
    expect(await availableOf(general.id)).toBe(availableAfterConfirmed);
    expect(
      await prisma.purchase.count({ where: { idempotencyKey: REJECTED_KEY } }),
    ).toBe(1);
  });

  it('RF-30/RF-51: misma clave con otro pasajero o token → 409', async () => {
    const availableBefore = await availableOf(general.id);
    const original = purchase(trip.id, general.id, 'Ana López', PAYMENT_TOKEN);
    const first = await postPurchase(
      app,
      '/api/web/purchases',
      original,
      PASSENGER_KEY,
    );

    expect(first.status).toBe(201);
    expect(first.body.status).toBe('CONFIRMED');

    const otherPassenger = await postPurchase(
      app,
      '/api/web/purchases',
      purchase(trip.id, general.id, 'Luis Pérez', PAYMENT_TOKEN),
      PASSENGER_KEY,
    );

    expect(otherPassenger.status).toBe(409);
    expect(otherPassenger.body).toEqual({
      error: {
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'La clave de idempotencia ya se usó con otros datos.',
      },
    });
    expect(JSON.stringify(otherPassenger.body)).not.toContain('stack');

    const tokenFirst = await postPurchase(
      app,
      '/api/web/purchases',
      purchase(trip.id, general.id, 'María Gómez', PAYMENT_TOKEN),
      TOKEN_KEY,
    );

    expect(tokenFirst.status).toBe(201);

    const otherToken = await postPurchase(
      app,
      '/api/web/purchases',
      purchase(trip.id, general.id, 'María Gómez', OTHER_TOKEN),
      TOKEN_KEY,
    );

    expect(otherToken.status).toBe(409);
    expect(otherToken.body).toEqual({
      error: {
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'La clave de idempotencia ya se usó con otros datos.',
      },
    });
    expect(JSON.stringify(otherToken.body)).not.toContain('stack');
    expect(chargesFor(charges, PASSENGER_KEY)).toBe(1);
    expect(chargesFor(charges, TOKEN_KEY)).toBe(1);
    expect(await availableOf(general.id)).toBe(availableBefore - 2);

    const storedPassenger = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: {
          channel: 'WEB',
          idempotencyKey: PASSENGER_KEY,
        },
      },
      include: { tickets: true },
    });
    expect(storedPassenger.folio.trim()).toBe(first.body.folio);
    expect(
      storedPassenger.tickets.map((ticket) => ticket.passengerName),
    ).toEqual(['ANA LÓPEZ']);
    expect(
      await prisma.purchase.count({ where: { idempotencyKey: PASSENGER_KEY } }),
    ).toBe(1);
    expect(
      await prisma.purchase.count({ where: { idempotencyKey: TOKEN_KEY } }),
    ).toBe(1);
  });

  it('RF-67: misma clave en web y POS → dos compras', async () => {
    const availableBefore = await availableOf(general.id);
    const body = purchase(trip.id, general.id, 'Ana López', PAYMENT_TOKEN);

    const web = await postPurchase(app, '/api/web/purchases', body, SHARED_KEY);
    const pos = await postPurchase(app, '/api/pos/purchases', body, SHARED_KEY);

    expect(web.status).toBe(201);
    expect(pos.status).toBe(201);
    expect(web.body.channel).toBe('WEB');
    expect(pos.body.channel).toBe('POS');
    expect(web.body.status).toBe('CONFIRMED');
    expect(pos.body.status).toBe('CONFIRMED');
    expect(web.body.folio).toEqual(expect.stringMatching(FOLIO_PATTERN));
    expect(pos.body.folio).toEqual(expect.stringMatching(FOLIO_PATTERN));
    expect(web.body.folio).not.toBe(pos.body.folio);

    const webRetry = await postPurchase(
      app,
      '/api/web/purchases',
      body,
      SHARED_KEY,
    );
    const posRetry = await postPurchase(
      app,
      '/api/pos/purchases',
      body,
      SHARED_KEY,
    );

    expect(webRetry.status).toBe(201);
    expect(webRetry.body).toEqual(web.body);
    expect(posRetry.status).toBe(201);
    expect(posRetry.body).toEqual(pos.body);
    expect(chargesFor(charges, SHARED_KEY)).toBe(2);
    expect(await availableOf(general.id)).toBe(availableBefore - 2);

    const stored = await prisma.purchase.findMany({
      where: { idempotencyKey: SHARED_KEY },
    });
    expect(stored.map((purchase) => purchase.channel).sort()).toEqual([
      'POS',
      'WEB',
    ]);
    expect(stored.map((purchase) => purchase.folio.trim()).sort()).toEqual(
      [web.body.folio, pos.body.folio].sort(),
    );
  });
});

function chargesFor(
  charges: readonly string[],
  idempotencyKey: string,
): number {
  return charges.filter((key) => key === idempotencyKey).length;
}

function purchase(
  tripId: string,
  ticketTypeId: string,
  passengerName: string,
  token: string,
): PurchaseBody {
  return {
    tripId,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: [
      {
        ticketTypeId,
        quantity: 1,
        passengerNames: [passengerName],
      },
    ],
    payment: { token },
  };
}

function postPurchase(
  app: INestApplication,
  route: string,
  body: PurchaseBody,
  idempotencyKey: string,
): Promise<request.Response> {
  return request(app.getHttpServer())
    .post(route)
    .set('Idempotency-Key', idempotencyKey)
    .send(body);
}

async function availableOf(ticketTypeId: string): Promise<number> {
  const ticketType = await prisma.ticketType.findUniqueOrThrow({
    where: { id: ticketTypeId },
  });
  return ticketType.available;
}

function localDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function addCalendarDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}
