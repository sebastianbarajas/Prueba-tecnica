import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import {
  type PaymentCharge,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const GENERAL_PRICE_CENTS = 65_000;
const PREFERENTE_PRICE_CENTS = 95_000;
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
  preferente?: TicketType;
}

interface HeldCharge {
  markStarted: () => void;
  released: Promise<void>;
}

describe('cupo insuficiente', () => {
  let app: INestApplication;
  let short: TripSeat;
  let mixed: TripSeat;
  let untouched: TripSeat;
  let lastSeat: TripSeat;
  const charges: PaymentCharge[] = [];
  const heldCharges = new Map<string, HeldCharge>();

  const paymentGateway: PaymentGateway = {
    charge: async (input) => {
      charges.push(input);
      const held = heldCharges.get(input.idempotencyKey);
      if (held) {
        held.markStarted();
        await held.released;
      }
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
    short = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(24),
      general: { capacity: 2, available: 2 },
    });
    mixed = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(48),
      general: { capacity: 5, available: 5 },
      preferente: { capacity: 2, available: 1 },
    });
    untouched = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(72),
      general: { capacity: 2, available: 2 },
    });
    lastSeat = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(96),
      general: { capacity: 1, available: 1 },
    });
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-24: cupo insuficiente (también mixto) → 409 sin registro', async () => {
    const shortKey = 'short-general';
    const shortAvailable = await availableOf(short.general.id);

    const shortResponse = await postPurchase(
      app,
      purchase(short.trip.id, [{ ticketType: short.general, quantity: 3 }]),
      shortKey,
    );

    expect(shortResponse.status).toBe(409);
    expect(shortResponse.body).toEqual({
      error: {
        code: 'INSUFFICIENT_CAPACITY',
        message: 'No hay cupo suficiente.',
      },
    });
    expect(JSON.stringify(shortResponse.body)).not.toContain('stack');
    await expectNoPurchase(shortKey);
    expect(
      await prisma.purchase.count({ where: { tripId: short.trip.id } }),
    ).toBe(0);
    expect(await availableOf(short.general.id)).toBe(shortAvailable);

    const mixedKey = 'mixed-short';
    const preferente = mixed.preferente;
    if (!preferente) {
      throw new Error('missing preferente ticket type');
    }
    const generalAvailable = await availableOf(mixed.general.id);
    const preferenteAvailable = await availableOf(preferente.id);

    const mixedResponse = await postPurchase(
      app,
      purchase(mixed.trip.id, [
        { ticketType: mixed.general, quantity: 1 },
        { ticketType: preferente, quantity: 2 },
      ]),
      mixedKey,
    );

    expect(mixedResponse.status).toBe(409);
    expect(mixedResponse.body).toEqual({
      error: {
        code: 'INSUFFICIENT_CAPACITY',
        message: 'No hay cupo suficiente.',
      },
    });
    expect(JSON.stringify(mixedResponse.body)).not.toContain('stack');
    await expectNoPurchase(mixedKey);
    expect(
      await prisma.purchase.count({ where: { tripId: mixed.trip.id } }),
    ).toBe(0);
    expect(await availableOf(mixed.general.id)).toBe(generalAvailable);
    expect(await availableOf(preferente.id)).toBe(preferenteAvailable);
  });

  it('RF-25: no se llama al proveedor', async () => {
    const idempotencyKey = 'no-provider';
    const chargesBefore = charges.length;
    const availableBefore = await availableOf(untouched.general.id);

    const response = await postPurchase(
      app,
      purchase(untouched.trip.id, [
        { ticketType: untouched.general, quantity: 3 },
      ]),
      idempotencyKey,
    );

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: 'INSUFFICIENT_CAPACITY',
        message: 'No hay cupo suficiente.',
      },
    });
    expect(charges).toHaveLength(chargesBefore);
    await expectNoPurchase(idempotencyKey);
    expect(
      await prisma.purchase.count({ where: { tripId: untouched.trip.id } }),
    ).toBe(0);
    expect(await availableOf(untouched.general.id)).toBe(availableBefore);
  });

  it('RF-56: con una compra en cobro (proveedor lento) otra compra no ve sus lugares', async () => {
    const holderKey = 'holding-seat';
    const otherKey = 'other-buyer';
    const hold = holdCharge(heldCharges, holderKey);
    const holderResponse = postPurchase(
      app,
      purchase(lastSeat.trip.id, [
        { ticketType: lastSeat.general, quantity: 1 },
      ]),
      holderKey,
    );
    void holderResponse.then(
      () => undefined,
      () => undefined,
    );

    try {
      await hold.started;

      const pending = await prisma.purchase.findUniqueOrThrow({
        where: {
          channel_idempotencyKey: { channel: 'WEB', idempotencyKey: holderKey },
        },
        include: { _count: { select: { tickets: true } } },
      });
      expect(pending.status).toBe('PENDING');
      expect(pending._count.tickets).toBe(0);
      expect(await availableOf(lastSeat.general.id)).toBe(0);

      const other = await postPurchase(
        app,
        purchase(lastSeat.trip.id, [
          { ticketType: lastSeat.general, quantity: 1 },
        ]),
        otherKey,
        '/api/pos/purchases',
      );

      expect(other.status).toBe(409);
      expect(other.body).toEqual({
        error: {
          code: 'INSUFFICIENT_CAPACITY',
          message: 'No hay cupo suficiente.',
        },
      });
      expect(JSON.stringify(other.body)).not.toContain('stack');
      await expectNoPurchase(otherKey);
      expect(charges.map((charge) => charge.idempotencyKey)).toEqual([
        holderKey,
      ]);
      expect(await availableOf(lastSeat.general.id)).toBe(0);

      hold.release();
      const confirmed = await holderResponse;
      expect(confirmed.status).toBe(201);
      expect(confirmed.body.status).toBe('CONFIRMED');
      expect(await availableOf(lastSeat.general.id)).toBe(0);
      expect(
        await prisma.ticket.count({
          where: { ticketTypeId: lastSeat.general.id },
        }),
      ).toBe(1);
    } finally {
      hold.release();
      await holderResponse.catch(() => undefined);
    }
  });
});

function holdCharge(
  heldCharges: Map<string, HeldCharge>,
  idempotencyKey: string,
): { started: Promise<void>; release: () => void } {
  let markStarted: () => void = () => undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  heldCharges.set(idempotencyKey, { markStarted, released });
  return { started, release };
}

function purchase(
  tripId: string,
  lines: { ticketType: TicketType; quantity: number }[],
): PurchaseBody {
  return {
    tripId,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: lines.map((line) => ({
      ticketTypeId: line.ticketType.id,
      quantity: line.quantity,
      passengerNames: Array.from(
        { length: line.quantity },
        (_, index) => `Pasajero ${index + 1}`,
      ),
    })),
    payment: { token: PAYMENT_TOKEN },
  };
}

function postPurchase(
  app: INestApplication,
  body: PurchaseBody,
  idempotencyKey: string,
  path = '/api/web/purchases',
): Promise<request.Response> {
  return request(app.getHttpServer())
    .post(path)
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
  general: { capacity: number; available: number };
  preferente?: { capacity: number; available: number };
}): Promise<TripSeat> {
  const trip = await prisma.trip.create({
    data: {
      originId: input.originId,
      destinationId: input.destinationId,
      departureAt: input.departureAt,
      ticketTypes: {
        create: [
          {
            name: 'General',
            priceCents: GENERAL_PRICE_CENTS,
            capacity: input.general.capacity,
            available: input.general.available,
          },
          ...(input.preferente
            ? [
                {
                  name: 'Preferente',
                  priceCents: PREFERENTE_PRICE_CENTS,
                  capacity: input.preferente.capacity,
                  available: input.preferente.available,
                },
              ]
            : []),
        ],
      },
    },
    include: { ticketTypes: true },
  });

  return {
    trip,
    general: ticketTypeNamed(trip.ticketTypes, 'General'),
    ...(input.preferente
      ? { preferente: ticketTypeNamed(trip.ticketTypes, 'Preferente') }
      : {}),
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
