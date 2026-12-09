import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import * as folioModule from '../../src/purchases/folio';
import { type PaymentGateway } from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const MERIDA_ZONE = 'America/Merida';
const MERIDA_OFFSET = '-06:00';
const GENERAL_PRICE_CENTS = 65_000;
const PAYMENT_TOKEN = 'tok_simulated';
const EXISTING_FOLIO = 'K7XM4QPA';
const RETRY_FOLIO = 'ABCDEFGH';
const OCCUPIED_KEY = 'folio-occupied-1';
const PURCHASE_KEY = 'folio-collision-1';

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

describe('colisión de folio', () => {
  let app: INestApplication;
  let trip: Trip;
  let general: TicketType;
  const chargedReferences: string[] = [];

  const paymentGateway: PaymentGateway = {
    charge: (input) => {
      chargedReferences.push(input.reference);
      return Promise.resolve('APPROVED');
    },
  };

  beforeAll(async () => {
    const originDay = addCalendarDays(localDate(new Date(), MERIDA_ZONE), 4);
    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: MERIDA_ZONE },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    const createdTrip = await prisma.trip.create({
      data: {
        originId: merida.id,
        destinationId: cancun.id,
        departureAt: new Date(`${originDay}T08:30:00${MERIDA_OFFSET}`),
        ticketTypes: {
          create: [
            {
              name: 'General',
              priceCents: GENERAL_PRICE_CENTS,
              capacity: 10,
              available: 10,
            },
          ],
        },
      },
      include: { ticketTypes: true },
    });
    const created = createdTrip.ticketTypes[0];
    if (!created) {
      throw new Error('missing ticket type General');
    }
    trip = createdTrip;
    general = created;

    await prisma.purchase.create({
      data: {
        folio: EXISTING_FOLIO,
        tripId: trip.id,
        channel: 'WEB',
        status: 'CONFIRMED',
        idempotencyKey: OCCUPIED_KEY,
        requestHash: 'occupied-folio',
        contactName: 'ANA LÓPEZ',
        contactEmail: 'ana@gmail.com',
        totalCents: GENERAL_PRICE_CENTS,
      },
    });

    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-13: generador forzado a repetir un folio existente → la compra se registra con otro folio', async () => {
    const generated: string[] = [];
    jest.spyOn(folioModule, 'generateFolio').mockImplementation(() => {
      const folio = generated.length === 0 ? EXISTING_FOLIO : RETRY_FOLIO;
      generated.push(folio);
      return folio;
    });

    const before = await prisma.ticketType.findUniqueOrThrow({
      where: { id: general.id },
    });
    const response = await request(app.getHttpServer())
      .post('/api/web/purchases')
      .set('Idempotency-Key', PURCHASE_KEY)
      .send(purchaseBody(trip.id, general.id));

    expect(response.status).toBe(201);
    expect(response.body.folio).toBe(RETRY_FOLIO);
    expect(response.body.folio).not.toBe(EXISTING_FOLIO);
    expect(response.body.status).toBe('CONFIRMED');
    expect(generated[0]).toBe(EXISTING_FOLIO);
    expect(generated).toContain(RETRY_FOLIO);

    const stored = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: {
          channel: 'WEB',
          idempotencyKey: PURCHASE_KEY,
        },
      },
    });
    const occupied = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: {
          channel: 'WEB',
          idempotencyKey: OCCUPIED_KEY,
        },
      },
    });
    const after = await prisma.ticketType.findUniqueOrThrow({
      where: { id: general.id },
    });

    expect(stored.folio.trim()).toBe(RETRY_FOLIO);
    expect(occupied.folio.trim()).toBe(EXISTING_FOLIO);
    expect(chargedReferences).toEqual([RETRY_FOLIO]);
    expect(before.available - after.available).toBe(1);
  });
});

function purchaseBody(tripId: string, ticketTypeId: string): PurchaseBody {
  return {
    tripId,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: [
      {
        ticketTypeId,
        quantity: 1,
        passengerNames: ['Ana López'],
      },
    ],
    payment: { token: PAYMENT_TOKEN },
  };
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
