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
const FOLIO_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const DECLINE_KEY = 'decline-rf26-web';
const RELEASE_KEY = 'release-rf57-web';
const FAIL_KEY = 'fail-rf58-web01';
const HANG_KEY = 'hang-rf58-web01';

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

interface HeldAvailability {
  general: number;
  preferente: number;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

describe('pago rechazado', () => {
  let app: INestApplication;
  let declined: TripSeat;
  let released: TripSeat;
  let failed: TripSeat;
  let hung: TripSeat;
  let heldDuringCharge: HeldAvailability | undefined;
  const hangs = new Map<string, Deferred<PaymentChargeResult>>();
  const failures = new Set<string>([FAIL_KEY]);

  const paymentGateway: PaymentGateway = {
    charge: async (input) => {
      const hang = hangs.get(input.idempotencyKey);
      if (hang) {
        return hang.promise;
      }
      if (failures.has(input.idempotencyKey)) {
        throw new Error('El proveedor de pago simulado falló.');
      }
      if (input.idempotencyKey === RELEASE_KEY && released.preferente) {
        heldDuringCharge = {
          general: await availableOf(released.general.id),
          preferente: await availableOf(released.preferente.id),
        };
      }
      return 'DECLINED';
    },
  };

  beforeAll(async () => {
    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: MERIDA_ZONE },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    const originId = merida.id;
    const destinationId = cancun.id;
    declined = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(24),
      general: { capacity: 10, available: 10 },
    });
    released = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(48),
      general: { capacity: 8, available: 8 },
      preferente: { capacity: 4, available: 4 },
    });
    failed = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(72),
      general: { capacity: 6, available: 6 },
    });
    hung = await createSeat({
      originId,
      destinationId,
      departureAt: hoursFromNow(96),
      general: { capacity: 5, available: 5 },
    });
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    for (const hang of hangs.values()) {
      hang.resolve('APPROVED');
    }
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-26/RF-54: rechazo → 201 REJECTED sin boletos', async () => {
    const response = await postPurchase(
      app,
      purchase(declined.trip.id, [
        { ticketType: declined.general, quantity: 1 },
      ]),
      DECLINE_KEY,
    );

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      folio: expect.stringMatching(FOLIO_PATTERN),
      status: 'REJECTED',
      channel: 'WEB',
      trip: {
        id: declined.trip.id,
        origin: 'Mérida',
        destination: 'Cancún',
        originTimezone: MERIDA_ZONE,
        departureAt: formatDepartureAt(declined.trip.departureAt, MERIDA_ZONE),
      },
      contact: { name: 'ANA LÓPEZ', email: 'a***@gmail.com' },
      items: [
        {
          ticketTypeId: declined.general.id,
          name: 'General',
          quantity: 1,
          unitPriceCents: GENERAL_PRICE_CENTS,
        },
      ],
      totalCents: GENERAL_PRICE_CENTS,
      createdAt: expect.any(String),
    });
    expect(response.body).not.toHaveProperty('tickets');
    expect(response.body).not.toHaveProperty('error');
    expect(JSON.stringify(response.body)).not.toContain('stack');

    const stored = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: {
          channel: 'WEB',
          idempotencyKey: DECLINE_KEY,
        },
      },
      include: { tickets: true },
    });
    expect(stored.status).toBe('REJECTED');
    expect(stored.tickets).toHaveLength(0);
    expect(stored.folio.trim()).toBe(response.body.folio);
    expect(new Date(response.body.createdAt).toISOString()).toBe(
      stored.createdAt.toISOString(),
    );
  });

  it('RF-57: lugares devueltos', async () => {
    const preferente = released.preferente;
    if (!preferente) {
      throw new Error('missing preferente ticket type');
    }
    const generalBefore = await availableOf(released.general.id);
    const preferenteBefore = await availableOf(preferente.id);

    const response = await postPurchase(
      app,
      purchase(released.trip.id, [
        { ticketType: released.general, quantity: 2 },
        { ticketType: preferente, quantity: 1 },
      ]),
      RELEASE_KEY,
    );

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('REJECTED');
    expect(response.body).not.toHaveProperty('tickets');
    expect(heldDuringCharge).toEqual({
      general: generalBefore - 2,
      preferente: preferenteBefore - 1,
    });
    expect(await availableOf(released.general.id)).toBe(generalBefore);
    expect(await availableOf(preferente.id)).toBe(preferenteBefore);

    const stored = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: {
          channel: 'WEB',
          idempotencyKey: RELEASE_KEY,
        },
      },
      include: { _count: { select: { tickets: true } } },
    });
    expect(stored.status).toBe('REJECTED');
    expect(stored._count.tickets).toBe(0);
  });

  it('RF-58: proveedor que falla o no responde → REJECTED y lugares devueltos', async () => {
    const failedBefore = await availableOf(failed.general.id);
    const failedResponse = await postPurchase(
      app,
      purchase(failed.trip.id, [{ ticketType: failed.general, quantity: 2 }]),
      FAIL_KEY,
    );

    expect(failedResponse.status).toBe(201);
    expect(failedResponse.body.status).toBe('REJECTED');
    expect(failedResponse.body).not.toHaveProperty('tickets');
    expect(failedResponse.body).not.toHaveProperty('error');
    expect(await availableOf(failed.general.id)).toBe(failedBefore);
    const failedPurchase = await prisma.purchase.findUniqueOrThrow({
      where: {
        channel_idempotencyKey: { channel: 'WEB', idempotencyKey: FAIL_KEY },
      },
      include: { _count: { select: { tickets: true } } },
    });
    expect(failedPurchase.status).toBe('REJECTED');
    expect(failedPurchase._count.tickets).toBe(0);

    const hungBefore = await availableOf(hung.general.id);
    const previousTimeout = process.env.PAYMENT_TIMEOUT_MS;
    process.env.PAYMENT_TIMEOUT_MS = '50';
    const hang = deferred<PaymentChargeResult>();
    hangs.set(HANG_KEY, hang);
    try {
      const started = Date.now();
      const hungResponse = await postPurchase(
        app,
        purchase(hung.trip.id, [{ ticketType: hung.general, quantity: 1 }]),
        HANG_KEY,
      );

      expect(Date.now() - started).toBeLessThan(10_000);
      expect(hungResponse.status).toBe(201);
      expect(hungResponse.body.status).toBe('REJECTED');
      expect(hungResponse.body).not.toHaveProperty('tickets');
      expect(hungResponse.body).not.toHaveProperty('error');
      expect(await availableOf(hung.general.id)).toBe(hungBefore);
      const hungPurchase = await prisma.purchase.findUniqueOrThrow({
        where: {
          channel_idempotencyKey: { channel: 'WEB', idempotencyKey: HANG_KEY },
        },
        include: { _count: { select: { tickets: true } } },
      });
      expect(hungPurchase.status).toBe('REJECTED');
      expect(hungPurchase._count.tickets).toBe(0);

      hang.resolve('APPROVED');
      await new Promise((resolve) => setTimeout(resolve, 50));
      const afterLateApproval = await prisma.purchase.findUniqueOrThrow({
        where: { id: hungPurchase.id },
        include: { _count: { select: { tickets: true } } },
      });
      expect(afterLateApproval.status).toBe('REJECTED');
      expect(afterLateApproval._count.tickets).toBe(0);
      expect(await availableOf(hung.general.id)).toBe(hungBefore);
    } finally {
      hang.resolve('APPROVED');
      if (previousTimeout === undefined) {
        delete process.env.PAYMENT_TIMEOUT_MS;
      } else {
        process.env.PAYMENT_TIMEOUT_MS = previousTimeout;
      }
    }
  });
});

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function purchase(
  tripId: string,
  lines: { ticketType: TicketType; quantity: number }[],
): PurchaseBody {
  return {
    tripId,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: lines.map((line, lineIndex) => ({
      ticketTypeId: line.ticketType.id,
      quantity: line.quantity,
      passengerNames: Array.from(
        { length: line.quantity },
        (_, index) => `Pasajero ${lineIndex + 1} ${index + 1}`,
      ),
    })),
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
