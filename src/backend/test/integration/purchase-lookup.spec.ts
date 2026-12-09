import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import { formatDepartureAt } from '../../src/catalog/catalog.service';
import {
  type PaymentChargeResult,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const MERIDA_ZONE = 'America/Merida';
const GENERAL_PRICE_CENTS = 65_000;
const PREFERENTE_PRICE_CENTS = 95_000;
const PAYMENT_TOKEN = 'tok_simulated';
const CONTACT_EMAIL = 'sebastian@gmail.com';
const MASKED_EMAIL = 's***@gmail.com';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONFIRMED_KEY = 'lookup-rf32-web';
const TICKETS_KEY = 'lookup-rf33-ok1';
const REJECTED_KEY = 'lookup-rf33-no1';
const SPACED_KEY = 'lookup-rf60-web';
const PENDING_KEY = 'lookup-rf34-pend';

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
  preferente: TicketType;
}

interface HeldCharge {
  markStarted: () => void;
  release: () => void;
  released: Promise<void>;
}

interface TicketPayload {
  id: string;
  ticketType: string;
  passengerName: string;
}

describe('consulta por folio', () => {
  let app: INestApplication;
  let seat: TripSeat;
  const declined = new Set<string>([REJECTED_KEY]);
  const heldCharges = new Map<string, HeldCharge>();

  const paymentGateway: PaymentGateway = {
    charge: async (input): Promise<PaymentChargeResult> => {
      const held = heldCharges.get(input.idempotencyKey);
      if (held) {
        held.markStarted();
        await held.released;
      }
      if (declined.has(input.idempotencyKey)) {
        return 'DECLINED';
      }
      return 'APPROVED';
    },
  };

  beforeAll(async () => {
    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: MERIDA_ZONE },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    seat = await createSeat(merida.id, cancun.id);
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    for (const held of heldCharges.values()) {
      held.release();
    }
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-32/RF-62: datos con correo enmascarado', async () => {
    const created = await postPurchase(
      app,
      mixedPurchase(seat, CONTACT_EMAIL),
      CONFIRMED_KEY,
    );
    expect(created.status).toBe(201);

    const response = await request(app.getHttpServer()).get(
      `/api/purchases/${created.body.folio}`,
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      folio: created.body.folio,
      status: 'CONFIRMED',
      channel: 'WEB',
      trip: {
        id: seat.trip.id,
        origin: 'Mérida',
        destination: 'Cancún',
        originTimezone: MERIDA_ZONE,
        departureAt: formatDepartureAt(seat.trip.departureAt, MERIDA_ZONE),
      },
      contact: { name: 'ANA LÓPEZ', email: MASKED_EMAIL },
      items: expect.arrayContaining([
        {
          ticketTypeId: seat.general.id,
          name: 'General',
          quantity: 2,
          unitPriceCents: GENERAL_PRICE_CENTS,
        },
        {
          ticketTypeId: seat.preferente.id,
          name: 'Preferente',
          quantity: 1,
          unitPriceCents: PREFERENTE_PRICE_CENTS,
        },
      ]),
      totalCents: 225_000,
      tickets: expect.arrayContaining(created.body.tickets),
      createdAt: created.body.createdAt,
    });
    expect(response.body.items).toHaveLength(2);
    expect(response.body.tickets).toHaveLength(3);
    expect(response.body.contact.email).toBe(MASKED_EMAIL);
    expect(JSON.stringify(response.body)).not.toContain(CONTACT_EMAIL);
    expect(JSON.stringify(response.body)).not.toContain('stack');
    expect(response.body).not.toHaveProperty('error');

    const stored = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: {
          channel: 'WEB',
          idempotencyKey: CONFIRMED_KEY,
        },
      },
    });
    expect(stored.contactEmail).toBe(CONTACT_EMAIL);
    expect(stored.contactName).toBe('ANA LÓPEZ');
    expect(stored.folio.trim()).toBe(response.body.folio);
    expect(stored.totalCents).toBe(225_000);
    expect(stored.channel).toBe('WEB');
  });

  it('RF-33: boletos solo en confirmada', async () => {
    const confirmed = await postPurchase(
      app,
      mixedPurchase(seat, 'ana@gmail.com'),
      TICKETS_KEY,
    );
    expect(confirmed.status).toBe(201);

    const confirmedLookup = await request(app.getHttpServer()).get(
      `/api/purchases/${confirmed.body.folio}`,
    );

    expect(confirmedLookup.status).toBe(200);
    expect(confirmedLookup.body.status).toBe('CONFIRMED');
    const tickets = confirmedLookup.body.tickets as TicketPayload[];
    expect(tickets).toHaveLength(3);
    expect(tickets).toEqual(expect.arrayContaining(confirmed.body.tickets));
    expect(new Set(tickets.map((ticket) => ticket.id)).size).toBe(3);
    expect(tickets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: expect.stringMatching(UUID_PATTERN),
          ticketType: 'General',
          passengerName: 'ANA LÓPEZ',
        }),
        expect.objectContaining({
          id: expect.stringMatching(UUID_PATTERN),
          ticketType: 'General',
          passengerName: 'LUIS PÉREZ',
        }),
        expect.objectContaining({
          id: expect.stringMatching(UUID_PATTERN),
          ticketType: 'Preferente',
          passengerName: 'MARÍA GÓMEZ',
        }),
      ]),
    );

    const storedTickets = await prisma.ticket.findMany({
      where: { id: { in: tickets.map((ticket) => ticket.id) } },
    });
    expect(storedTickets).toHaveLength(3);

    const rejected = await postPurchase(
      app,
      singlePurchase(seat, 'luis@example.com'),
      REJECTED_KEY,
    );
    expect(rejected.status).toBe(201);
    expect(rejected.body.status).toBe('REJECTED');
    expect(rejected.body).not.toHaveProperty('tickets');

    const rejectedLookup = await request(app.getHttpServer()).get(
      `/api/purchases/${rejected.body.folio}`,
    );

    expect(rejectedLookup.status).toBe(200);
    expect(rejectedLookup.body.status).toBe('REJECTED');
    expect(rejectedLookup.body.channel).toBe('WEB');
    expect(rejectedLookup.body.contact).toEqual({
      name: 'ANA LÓPEZ',
      email: 'l***@example.com',
    });
    expect(rejectedLookup.body.totalCents).toBe(GENERAL_PRICE_CENTS);
    expect(rejectedLookup.body).not.toHaveProperty('tickets');
    expect(rejectedLookup.body).not.toHaveProperty('error');
    expect(JSON.stringify(rejectedLookup.body)).not.toContain(
      'luis@example.com',
    );

    const stored = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: {
          channel: 'WEB',
          idempotencyKey: REJECTED_KEY,
        },
      },
      include: { tickets: true },
    });
    expect(stored.status).toBe('REJECTED');
    expect(stored.tickets).toHaveLength(0);
  });

  it('RF-34: folio inexistente → 404', async () => {
    const missing = await request(app.getHttpServer()).get(
      '/api/purchases/ZZZZZZZZ',
    );
    const malformed = await request(app.getHttpServer()).get(
      '/api/purchases/no-es-un-folio',
    );

    const hold = holdCharge(heldCharges, PENDING_KEY);
    const pendingPurchase = postPurchase(
      app,
      singlePurchase(seat, 'pending@example.com'),
      PENDING_KEY,
    );
    void pendingPurchase.then(
      () => undefined,
      () => undefined,
    );

    try {
      await hold.started;
      const pending = await prisma.purchase.findUniqueOrThrow({
        where: {
          channel_idempotencyKey: {
            channel: 'WEB',
            idempotencyKey: PENDING_KEY,
          },
        },
      });
      expect(pending.status).toBe('PENDING');

      const hidden = await request(app.getHttpServer()).get(
        `/api/purchases/${pending.folio.trim()}`,
      );

      for (const response of [missing, malformed, hidden]) {
        expect(response.status).toBe(404);
        expect(response.body).toEqual({
          error: {
            code: 'PURCHASE_NOT_FOUND',
            message: 'No se encontró la compra.',
          },
        });
        expect(JSON.stringify(response.body)).not.toContain('stack');
      }
      expect(JSON.stringify(hidden.body)).not.toContain('pending@example.com');

      const stillPending = await prisma.purchase.findUniqueOrThrow({
        where: { id: pending.id },
      });
      expect(stillPending.status).toBe('PENDING');
    } finally {
      hold.release();
      await pendingPurchase.catch(() => undefined);
    }
  });

  it('RF-60: folio con minúsculas y espacios', async () => {
    const created = await postPurchase(
      app,
      singlePurchase(seat, CONTACT_EMAIL),
      SPACED_KEY,
    );
    expect(created.status).toBe(201);
    const folio = created.body.folio as string;

    const response = await request(app.getHttpServer()).get(
      `/api/purchases/${encodeURIComponent(`  ${folio.toLowerCase()}  `)}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.folio).toBe(folio);
    expect(response.body.folio).toBe(folio.toUpperCase());
    expect(response.body.status).toBe(created.body.status);
    expect(response.body.channel).toBe('WEB');
    expect(response.body.contact).toEqual({
      name: 'ANA LÓPEZ',
      email: MASKED_EMAIL,
    });
    expect(response.body.trip).toEqual(created.body.trip);
    expect(response.body.items).toEqual(
      expect.arrayContaining(created.body.items),
    );
    expect(response.body.items).toHaveLength(created.body.items.length);
    expect(response.body.totalCents).toBe(created.body.totalCents);
    expect(response.body.createdAt).toBe(created.body.createdAt);
    expect(response.body.tickets).toEqual(
      expect.arrayContaining(created.body.tickets),
    );
    expect(response.body.tickets).toHaveLength(created.body.tickets.length);
    expect(JSON.stringify(response.body)).not.toContain(CONTACT_EMAIL);
  });
});

function mixedPurchase(seat: TripSeat, email: string): PurchaseBody {
  return {
    tripId: seat.trip.id,
    contact: { name: 'Ana López', email },
    items: [
      {
        ticketTypeId: seat.general.id,
        quantity: 2,
        passengerNames: ['Ana López', 'Luis Pérez'],
      },
      {
        ticketTypeId: seat.preferente.id,
        quantity: 1,
        passengerNames: ['María Gómez'],
      },
    ],
    payment: { token: PAYMENT_TOKEN },
  };
}

function singlePurchase(seat: TripSeat, email: string): PurchaseBody {
  return {
    tripId: seat.trip.id,
    contact: { name: 'Ana López', email },
    items: [
      {
        ticketTypeId: seat.general.id,
        quantity: 1,
        passengerNames: ['Ana López'],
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

function holdCharge(
  heldCharges: Map<string, HeldCharge>,
  idempotencyKey: string,
): { started: Promise<void>; release: () => void } {
  let markStarted: () => void = () => undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  let releaseHeld: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    releaseHeld = resolve;
  });
  const held = {
    markStarted,
    release: () => {
      releaseHeld();
    },
    released,
  };
  heldCharges.set(idempotencyKey, held);
  return { started, release: held.release };
}

async function createSeat(
  originId: string,
  destinationId: string,
): Promise<TripSeat> {
  const trip = await prisma.trip.create({
    data: {
      originId,
      destinationId,
      departureAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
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
