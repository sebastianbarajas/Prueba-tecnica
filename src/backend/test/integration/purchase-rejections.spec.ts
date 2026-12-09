import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import {
  type PaymentCharge,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const MISSING_TRIP_ID = '00000000-0000-4000-8000-000000000000';
const GENERAL_PRICE_CENTS = 65_000;
const PAYMENT_TOKEN = 'tok_simulated';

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

interface TripSeat {
  trip: Trip;
  general: TicketType;
}

describe('rechazos de compra que dependen de la base', () => {
  let app: INestApplication;
  let future: TripSeat;
  let other: TripSeat;
  let limited: TripSeat;
  let departed: TripSeat;
  const charges: PaymentCharge[] = [];

  const paymentGateway: PaymentGateway = {
    charge: async (input) => {
      charges.push(input);
      return 'APPROVED';
    },
  };

  beforeAll(async () => {
    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: 'America/Merida' },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    const originId = merida.id;
    const destinationId = cancun.id;
    future = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(24),
    });
    other = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(48),
    });
    limited = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(72),
      maxTicketsPerPurchase: 2,
      capacity: 10,
    });
    departed = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(-2),
      capacity: 10,
    });
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-20: tipo de otro viaje → 400', async () => {
    const idempotencyKey = 'foreign-type';
    const chargesBefore = charges.length;
    const futureAvailable = future.general.available;
    const otherAvailable = other.general.available;

    const response = await postPurchase(
      app,
      purchase(future.trip.id, other.general.id, 1),
      idempotencyKey,
    );

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos son inválidos.',
        details: [
          {
            field: 'items.0.ticketTypeId',
            message: 'no pertenece al viaje',
          },
        ],
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('stack');
    await expectNoPurchase(idempotencyKey);
    expect(charges).toHaveLength(chargesBefore);
    expect(await availableOf(future.general.id)).toBe(futureAvailable);
    expect(await availableOf(other.general.id)).toBe(otherAvailable);
  });

  it('RF-21: exceso del máximo → 400', async () => {
    const idempotencyKey = 'over-the-max';
    const chargesBefore = charges.length;
    const availableBefore = limited.general.available;

    const response = await postPurchase(
      app,
      purchase(limited.trip.id, limited.general.id, 3),
      idempotencyKey,
    );

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos son inválidos.',
        details: [
          {
            field: 'items',
            message: 'excede el máximo por compra',
          },
        ],
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('stack');
    await expectNoPurchase(idempotencyKey);
    expect(
      await prisma.purchase.count({ where: { tripId: limited.trip.id } }),
    ).toBe(0);
    expect(charges).toHaveLength(chargesBefore);
    expect(await availableOf(limited.general.id)).toBe(availableBefore);
  });

  it('RF-22: viaje inexistente → 404', async () => {
    const idempotencyKey = 'missing-trip';
    const chargesBefore = charges.length;

    const response = await postPurchase(
      app,
      purchase(MISSING_TRIP_ID, future.general.id, 1),
      idempotencyKey,
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'TRIP_NOT_FOUND',
        message: 'No se encontró el viaje.',
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('stack');
    await expectNoPurchase(idempotencyKey);
    expect(charges).toHaveLength(chargesBefore);
  });

  it('RF-23: viaje salido → 409 TRIP_DEPARTED sin registro', async () => {
    const idempotencyKey = 'departed-trip';
    const chargesBefore = charges.length;
    const availableBefore = departed.general.available;

    const response = await postPurchase(
      app,
      purchase(departed.trip.id, departed.general.id, 1),
      idempotencyKey,
    );

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: 'TRIP_DEPARTED',
        message: 'El viaje ya salió.',
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('stack');
    await expectNoPurchase(idempotencyKey);
    expect(
      await prisma.purchase.count({ where: { tripId: departed.trip.id } }),
    ).toBe(0);
    expect(charges).toHaveLength(chargesBefore);
    expect(await availableOf(departed.general.id)).toBe(availableBefore);
  });
});

function purchase(
  tripId: string,
  ticketTypeId: string,
  quantity: number,
): PurchaseBody {
  return {
    tripId,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: [
      {
        ticketTypeId,
        quantity,
        passengerNames: Array.from(
          { length: quantity },
          (_, index) => `Pasajero ${index + 1}`,
        ),
      },
    ],
    payment: { token: PAYMENT_TOKEN },
  };
}

function postPurchase(
  app: INestApplication,
  body: PurchaseBody,
  idempotencyKey: string,
): Promise<request.Response> {
  return request(app.getHttpServer())
    .post('/api/web/purchases')
    .set('Idempotency-Key', idempotencyKey)
    .send(body);
}

async function expectNoPurchase(idempotencyKey: string): Promise<void> {
  expect(
    await prisma.purchase.count({
      where: { idempotencyKey },
    }),
  ).toBe(0);
}

async function availableOf(ticketTypeId: string): Promise<number> {
  const ticketType = await prisma.ticketType.findUniqueOrThrow({
    where: { id: ticketTypeId },
  });
  return ticketType.available;
}

async function createSeat(input: {
  originId: string;
  destinationId: string;
  departureAt: Date;
  maxTicketsPerPurchase?: number;
  capacity?: number;
}): Promise<TripSeat> {
  const capacity = input.capacity ?? 30;
  const trip = await prisma.trip.create({
    data: {
      originId: input.originId,
      destinationId: input.destinationId,
      departureAt: input.departureAt,
      maxTicketsPerPurchase: input.maxTicketsPerPurchase,
      ticketTypes: {
        create: [
          {
            name: 'General',
            priceCents: GENERAL_PRICE_CENTS,
            capacity,
            available: capacity,
          },
        ],
      },
    },
    include: { ticketTypes: true },
  });

  return {
    trip,
    general: ticketTypeNamed(trip.ticketTypes, 'General'),
  };
}

function ticketTypeNamed(ticketTypes: TicketType[], name: string): TicketType {
  const ticketType = ticketTypes.find((type) => type.name === name);
  if (!ticketType) {
    throw new Error(`missing ticket type ${name}`);
  }
  return ticketType;
}

function hoursFromNow(hours: number): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}
