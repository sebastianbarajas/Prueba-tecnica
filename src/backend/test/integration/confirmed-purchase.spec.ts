import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import { hashPurchaseRequest } from '../../src/purchases/request-hash';
import {
  type PaymentCharge,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const MERIDA_ZONE = 'America/Merida';
const MERIDA_OFFSET = '-06:00';
const GENERAL_PRICE_CENTS = 65_000;
const PREFERENTE_PRICE_CENTS = 95_000;
const PAYMENT_TOKEN = 'tok_simulated';
const FOLIO_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  channel?: string;
}

interface ChargeObservation {
  charge: PaymentCharge;
  status: string;
  itemCount: number;
  ticketCount: number;
}

interface TripFixture {
  trip: Trip;
  originDay: string;
  general: TicketType;
  preferente: TicketType;
}

describe('compra confirmada', () => {
  let app: INestApplication;
  let fixture: TripFixture;
  const observations: ChargeObservation[] = [];

  const paymentGateway: PaymentGateway = {
    charge: async (input) => {
      const purchase = await prisma.purchase.findFirst({
        where: { idempotencyKey: input.idempotencyKey },
        include: {
          items: true,
          _count: { select: { tickets: true } },
        },
      });
      observations.push({
        charge: input,
        status: purchase?.status ?? 'MISSING',
        itemCount: purchase?.items.length ?? 0,
        ticketCount: purchase?._count.tickets ?? 0,
      });
      return 'APPROVED';
    },
  };

  beforeAll(async () => {
    fixture = await createTripFixture();
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-11/RF-12: compra mixta confirmada con un boleto por pasajero', async () => {
    const idempotencyKey = 'mixed-purchase-1';
    const body = mixedPurchase(fixture);

    const response = await postPurchase(
      app,
      '/api/web/purchases',
      body,
      idempotencyKey,
    );

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      folio: expect.stringMatching(FOLIO_PATTERN),
      status: 'CONFIRMED',
      channel: 'WEB',
      trip: {
        id: fixture.trip.id,
        origin: 'Mérida',
        destination: 'Cancún',
        originTimezone: MERIDA_ZONE,
        departureAt: `${fixture.originDay}T08:30:00${MERIDA_OFFSET}`,
      },
      contact: { name: 'ANA LÓPEZ', email: 'a***@gmail.com' },
      items: [
        {
          ticketTypeId: fixture.general.id,
          name: 'General',
          quantity: 2,
          unitPriceCents: GENERAL_PRICE_CENTS,
        },
        {
          ticketTypeId: fixture.preferente.id,
          name: 'Preferente',
          quantity: 1,
          unitPriceCents: PREFERENTE_PRICE_CENTS,
        },
      ],
      totalCents: 225_000,
      tickets: [
        {
          id: expect.stringMatching(UUID_PATTERN),
          ticketType: 'General',
          passengerName: 'ANA LÓPEZ',
        },
        {
          id: expect.stringMatching(UUID_PATTERN),
          ticketType: 'General',
          passengerName: 'LUIS PÉREZ',
        },
        {
          id: expect.stringMatching(UUID_PATTERN),
          ticketType: 'Preferente',
          passengerName: 'MARÍA GÓMEZ',
        },
      ],
      createdAt: expect.any(String),
    });

    const tickets = response.body.tickets as { id: string }[];
    expect(new Set(tickets.map((ticket) => ticket.id)).size).toBe(3);

    const duringCharge = observationFor(observations, idempotencyKey);
    expect(duringCharge.status).toBe('PENDING');
    expect(duringCharge.itemCount).toBe(2);
    expect(duringCharge.ticketCount).toBe(0);

    const stored = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: { channel: 'WEB', idempotencyKey },
      },
      include: {
        items: true,
        tickets: true,
      },
    });
    expect(stored.folio.trim()).toBe(response.body.folio);
    expect(stored.status).toBe('CONFIRMED');
    expect(stored.channel).toBe('WEB');
    expect(stored.contactName).toBe('ANA LÓPEZ');
    expect(stored.contactEmail).toBe('ana@gmail.com');
    expect(stored.totalCents).toBe(225_000);
    expect(stored.requestHash).toBe(
      hashPurchaseRequest({
        tripId: fixture.trip.id,
        contactName: body.contact.name,
        contactEmail: body.contact.email,
        items: body.items,
        paymentToken: PAYMENT_TOKEN,
      }),
    );
    expect(stored.requestHash).not.toContain(PAYMENT_TOKEN);
    expect(JSON.stringify(stored)).not.toContain(PAYMENT_TOKEN);
    expect(stored.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ticketTypeId: fixture.general.id,
          quantity: 2,
          unitPriceCents: GENERAL_PRICE_CENTS,
        }),
        expect.objectContaining({
          ticketTypeId: fixture.preferente.id,
          quantity: 1,
          unitPriceCents: PREFERENTE_PRICE_CENTS,
        }),
      ]),
    );
    expect(stored.tickets).toHaveLength(3);
    expect(stored.tickets.map((ticket) => ticket.id).sort()).toEqual(
      tickets.map((ticket) => ticket.id).sort(),
    );
    expect(new Date(response.body.createdAt).toISOString()).toBe(
      stored.createdAt.toISOString(),
    );
  });

  it('RF-15/RF-16: el proveedor falso recibe el total', async () => {
    const idempotencyKey = 'mixed-purchase-2';
    const response = await postPurchase(
      app,
      '/api/web/purchases',
      mixedPurchase(fixture),
      idempotencyKey,
    );

    expect(response.status).toBe(201);
    expect(response.body.totalCents).toBe(225_000);

    const duringCharge = observationFor(observations, idempotencyKey);
    expect(duringCharge.charge).toEqual({
      amountCents: 225_000,
      currency: 'MXN',
      reference: response.body.folio,
      idempotencyKey,
      paymentToken: PAYMENT_TOKEN,
    });
    expect(
      observations.filter(
        (entry) => entry.charge.idempotencyKey === idempotencyKey,
      ),
    ).toHaveLength(1);
  });

  it('RF-17: canal según la ruta aunque el cuerpo diga otro', async () => {
    const webKey = 'route-web-01';
    const posKey = 'route-pos-01';
    const webBody = singleGeneral(fixture);
    webBody.channel = 'POS';
    const posBody = singleGeneral(fixture);
    posBody.channel = 'WEB';

    const web = await postPurchase(app, '/api/web/purchases', webBody, webKey);
    const pos = await postPurchase(app, '/api/pos/purchases', posBody, posKey);

    expect(web.status).toBe(201);
    expect(pos.status).toBe(201);
    expect(web.body.channel).toBe('WEB');
    expect(pos.body.channel).toBe('POS');

    const storedWeb = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: { channel: 'WEB', idempotencyKey: webKey },
      },
    });
    const storedPos = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: { channel: 'POS', idempotencyKey: posKey },
      },
    });
    expect(storedWeb.channel).toBe('WEB');
    expect(storedPos.channel).toBe('POS');
    expect(storedWeb.folio.trim()).toBe(web.body.folio);
    expect(storedPos.folio.trim()).toBe(pos.body.folio);
  });

  it('RNF-2: available descontado igual a boletos emitidos', async () => {
    const beforeGeneral = await prisma.ticketType.findUniqueOrThrow({
      where: { id: fixture.general.id },
    });
    const beforePreferente = await prisma.ticketType.findUniqueOrThrow({
      where: { id: fixture.preferente.id },
    });
    const idempotencyKey = 'seats-purchase1';

    const response = await postPurchase(
      app,
      '/api/web/purchases',
      mixedPurchase(fixture),
      idempotencyKey,
    );

    expect(response.status).toBe(201);

    const stored = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: { channel: 'WEB', idempotencyKey },
      },
    });
    const afterGeneral = await prisma.ticketType.findUniqueOrThrow({
      where: { id: fixture.general.id },
    });
    const afterPreferente = await prisma.ticketType.findUniqueOrThrow({
      where: { id: fixture.preferente.id },
    });
    const generalTickets = await prisma.ticket.count({
      where: { purchaseId: stored.id, ticketTypeId: fixture.general.id },
    });
    const preferenteTickets = await prisma.ticket.count({
      where: { purchaseId: stored.id, ticketTypeId: fixture.preferente.id },
    });

    expect(beforeGeneral.available - afterGeneral.available).toBe(2);
    expect(generalTickets).toBe(2);
    expect(beforeGeneral.available - afterGeneral.available).toBe(
      generalTickets,
    );
    expect(beforePreferente.available - afterPreferente.available).toBe(1);
    expect(preferenteTickets).toBe(1);
    expect(beforePreferente.available - afterPreferente.available).toBe(
      preferenteTickets,
    );

    const confirmedGeneral = await prisma.ticket.count({
      where: {
        ticketTypeId: fixture.general.id,
        purchase: { status: 'CONFIRMED' },
      },
    });
    const confirmedPreferente = await prisma.ticket.count({
      where: {
        ticketTypeId: fixture.preferente.id,
        purchase: { status: 'CONFIRMED' },
      },
    });
    expect(afterGeneral.available + confirmedGeneral).toBe(
      afterGeneral.capacity,
    );
    expect(afterPreferente.available + confirmedPreferente).toBe(
      afterPreferente.capacity,
    );
  });
});

function mixedPurchase(fixture: TripFixture): PurchaseBody {
  return {
    tripId: fixture.trip.id,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: [
      {
        ticketTypeId: fixture.general.id,
        quantity: 2,
        passengerNames: ['Ana López', 'Luis Pérez'],
      },
      {
        ticketTypeId: fixture.preferente.id,
        quantity: 1,
        passengerNames: ['María Gómez'],
      },
    ],
    payment: { token: PAYMENT_TOKEN },
  };
}

function singleGeneral(fixture: TripFixture): PurchaseBody {
  return {
    tripId: fixture.trip.id,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: [
      {
        ticketTypeId: fixture.general.id,
        quantity: 1,
        passengerNames: ['Ana López'],
      },
    ],
    payment: { token: PAYMENT_TOKEN },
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

function observationFor(
  observations: ChargeObservation[],
  idempotencyKey: string,
): ChargeObservation {
  const observation = observations.find(
    (entry) => entry.charge.idempotencyKey === idempotencyKey,
  );
  if (!observation) {
    throw new Error(`missing charge for ${idempotencyKey}`);
  }
  return observation;
}

async function createTripFixture(): Promise<TripFixture> {
  const originDay = addCalendarDays(localDate(new Date(), MERIDA_ZONE), 3);
  const merida = await prisma.location.create({
    data: { name: 'Mérida', timezone: MERIDA_ZONE },
  });
  const cancun = await prisma.location.create({
    data: { name: 'Cancún', timezone: 'America/Cancun' },
  });
  const trip = await prisma.trip.create({
    data: {
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: new Date(`${originDay}T08:30:00${MERIDA_OFFSET}`),
      ticketTypes: {
        create: [
          {
            name: 'General',
            priceCents: GENERAL_PRICE_CENTS,
            capacity: 30,
            available: 30,
          },
          {
            name: 'Preferente',
            priceCents: PREFERENTE_PRICE_CENTS,
            capacity: 10,
            available: 10,
          },
        ],
      },
    },
    include: { ticketTypes: true },
  });

  return {
    trip,
    originDay,
    general: ticketTypeNamed(trip.ticketTypes, 'General'),
    preferente: ticketTypeNamed(trip.ticketTypes, 'Preferente'),
  };
}

function ticketTypeNamed(ticketTypes: TicketType[], name: string): TicketType {
  const ticketType = ticketTypes.find((type) => type.name === name);
  if (!ticketType) {
    throw new Error(`missing ticket type ${name}`);
  }
  return ticketType;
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
