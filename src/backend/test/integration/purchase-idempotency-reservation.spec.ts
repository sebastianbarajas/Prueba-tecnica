import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import {
  type PaymentChargeResult,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const GENERAL_PRICE_CENTS = 65_000;
const PAYMENT_TOKEN = 'tok_simulated';
const FOLIO_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const IN_PROGRESS_KEY = 'charging-key01';
const HOLDER_KEY = 'holding-last-seat';
const RETRY_KEY = 'capacity-retry1';
const COLLISION_KEY = 'insert-collision1';
const OPEN_CAPACITY = 5;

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

interface Seat {
  trip: Trip;
  general: TicketType;
}

interface HeldCharge {
  markStarted: () => void;
  released: Promise<void>;
}

describe('idempotencia: cobro, choque e intento sin registro', () => {
  let app: INestApplication;
  let inProgress: Seat;
  let freedSeat: Seat;
  let collisionSeat: Seat;
  const charges: string[] = [];
  const heldCharges = new Map<string, HeldCharge>();
  const outcomes = new Map<string, PaymentChargeResult>();

  const paymentGateway: PaymentGateway = {
    charge: async (input) => {
      charges.push(input.idempotencyKey);
      const held = heldCharges.get(input.idempotencyKey);
      if (held) {
        held.markStarted();
        await held.released;
      }
      return outcomes.get(input.idempotencyKey) ?? 'APPROVED';
    },
  };

  beforeAll(async () => {
    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: 'America/Merida' },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    inProgress = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(24),
      capacity: OPEN_CAPACITY,
    });
    freedSeat = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(48),
      capacity: 1,
    });
    collisionSeat = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(72),
      capacity: OPEN_CAPACITY,
    });
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-70: clave en cobro → 409 sin otro cobro', async () => {
    const availableBefore = await availableOf(inProgress.general.id);
    const hold = holdCharge(heldCharges, IN_PROGRESS_KEY);
    const body = purchase(
      inProgress.trip.id,
      inProgress.general.id,
      'Ana López',
    );
    const first = postPurchase(app, body, IN_PROGRESS_KEY);
    void first.then(
      () => undefined,
      () => undefined,
    );

    try {
      await hold.started;

      const same = await postPurchase(app, body, IN_PROGRESS_KEY);
      expect(same.status).toBe(409);
      expect(same.body).toEqual({
        error: {
          code: 'IDEMPOTENCY_IN_PROGRESS',
          message: 'Hay una compra en curso con esta clave.',
        },
      });
      expect(JSON.stringify(same.body)).not.toContain('stack');

      const otherPassenger = await postPurchase(
        app,
        purchase(inProgress.trip.id, inProgress.general.id, 'Luis Pérez'),
        IN_PROGRESS_KEY,
      );
      expect(otherPassenger.status).toBe(409);
      expect(otherPassenger.body).toEqual({
        error: {
          code: 'IDEMPOTENCY_IN_PROGRESS',
          message: 'Hay una compra en curso con esta clave.',
        },
      });
      expect(JSON.stringify(otherPassenger.body)).not.toContain('stack');
      expect(chargesFor(charges, IN_PROGRESS_KEY)).toBe(1);
      expect(await purchaseCount(IN_PROGRESS_KEY)).toBe(1);
      expect(await availableOf(inProgress.general.id)).toBe(
        availableBefore - 1,
      );

      const pending = await prisma.purchase.findUniqueOrThrow({
        where: {
          channel_idempotencyKey: {
            channel: 'WEB',
            idempotencyKey: IN_PROGRESS_KEY,
          },
        },
        include: { _count: { select: { tickets: true } } },
      });
      expect(pending.status).toBe('PENDING');
      expect(pending._count.tickets).toBe(0);

      hold.release();
      const confirmed = await first;
      expect(confirmed.status).toBe(201);
      expect(confirmed.body.status).toBe('CONFIRMED');
      expect(confirmed.body.folio).toEqual(
        expect.stringMatching(FOLIO_PATTERN),
      );

      const retry = await postPurchase(app, body, IN_PROGRESS_KEY);
      expect(retry.status).toBe(201);
      expect(retry.body).toEqual(confirmed.body);
      expect(chargesFor(charges, IN_PROGRESS_KEY)).toBe(1);
      expect(await purchaseCount(IN_PROGRESS_KEY)).toBe(1);
      expect(await availableOf(inProgress.general.id)).toBe(
        availableBefore - 1,
      );
    } finally {
      hold.release();
      await first.catch(() => undefined);
    }
  });

  it('RF-53: tras 409 por cupo, la misma clave se procesa como nueva', async () => {
    const hold = holdCharge(heldCharges, HOLDER_KEY);
    outcomes.set(HOLDER_KEY, 'DECLINED');
    const holderBody = purchase(
      freedSeat.trip.id,
      freedSeat.general.id,
      'Ana López',
    );
    const holder = postPurchase(app, holderBody, HOLDER_KEY);
    void holder.then(
      () => undefined,
      () => undefined,
    );

    try {
      await hold.started;
      expect(await availableOf(freedSeat.general.id)).toBe(0);

      const blockedBody = purchase(
        freedSeat.trip.id,
        freedSeat.general.id,
        'Luis Pérez',
      );
      const blocked = await postPurchase(app, blockedBody, RETRY_KEY);
      expect(blocked.status).toBe(409);
      expect(blocked.body).toEqual({
        error: {
          code: 'INSUFFICIENT_CAPACITY',
          message: 'No hay cupo suficiente.',
        },
      });
      expect(JSON.stringify(blocked.body)).not.toContain('stack');
      expect(await purchaseCount(RETRY_KEY)).toBe(0);
      expect(chargesFor(charges, RETRY_KEY)).toBe(0);
      expect(await availableOf(freedSeat.general.id)).toBe(0);

      hold.release();
      const rejected = await holder;
      expect(rejected.status).toBe(201);
      expect(rejected.body.status).toBe('REJECTED');
      expect(rejected.body).not.toHaveProperty('tickets');
      expect(await availableOf(freedSeat.general.id)).toBe(1);
      expect(await purchaseCount(RETRY_KEY)).toBe(0);

      const retried = await postPurchase(app, blockedBody, RETRY_KEY);
      expect(retried.status).toBe(201);
      expect(retried.body.status).toBe('CONFIRMED');
      expect(retried.body.folio).toEqual(expect.stringMatching(FOLIO_PATTERN));
      expect(retried.body.folio).not.toBe(rejected.body.folio);
      expect(retried.body.tickets).toEqual([
        expect.objectContaining({
          ticketType: 'General',
          passengerName: 'LUIS PÉREZ',
        }),
      ]);
      expect(chargesFor(charges, RETRY_KEY)).toBe(1);
      expect(chargesFor(charges, HOLDER_KEY)).toBe(1);
      expect(await purchaseCount(RETRY_KEY)).toBe(1);
      expect(await availableOf(freedSeat.general.id)).toBe(0);

      const stored = await prisma.purchase.findUniqueOrThrow({
        where: {
          channel_idempotencyKey: {
            channel: 'WEB',
            idempotencyKey: RETRY_KEY,
          },
        },
        include: { tickets: true },
      });
      expect(stored.status).toBe('CONFIRMED');
      expect(stored.folio.trim()).toBe(retried.body.folio);
      expect(stored.tickets).toHaveLength(1);
    } finally {
      hold.release();
      await holder.catch(() => undefined);
    }
  });

  it('RF-31: choque en la inserción no crea una segunda compra', async () => {
    const availableBefore = await availableOf(collisionSeat.general.id);
    const lock = holdTicketTypeLock(collisionSeat.general.id);
    const chargeHold = holdCharge(heldCharges, COLLISION_KEY);
    const body = purchase(
      collisionSeat.trip.id,
      collisionSeat.general.id,
      'Ana López',
    );
    let first: Promise<request.Response> | undefined;
    let second: Promise<request.Response> | undefined;

    try {
      await lock.acquired;
      first = postPurchase(app, body, COLLISION_KEY);
      second = postPurchase(app, body, COLLISION_KEY);
      void first.then(
        () => undefined,
        () => undefined,
      );
      void second.then(
        () => undefined,
        () => undefined,
      );

      // Both requests pass the lookup, then wait on the seat row, so the
      // second insert hits the unique key instead of seeing a PENDING row.
      await waitForLockWaiters(2);
      await lock.release();
      await withTimeout(chargeHold.started, 5_000, 'charge did not start');

      const loser = await withTimeout(
        Promise.race([
          first.then((response) => ({ source: 'first' as const, response })),
          second.then((response) => ({ source: 'second' as const, response })),
        ]),
        5_000,
        'neither request finished while the charge was still in progress',
      );

      expect(loser.response.status).toBe(409);
      expect(loser.response.body).toEqual({
        error: {
          code: 'IDEMPOTENCY_IN_PROGRESS',
          message: 'Hay una compra en curso con esta clave.',
        },
      });
      expect(JSON.stringify(loser.response.body)).not.toContain('stack');
      expect(chargesFor(charges, COLLISION_KEY)).toBe(1);
      expect(await purchaseCount(COLLISION_KEY)).toBe(1);
      expect(await availableOf(collisionSeat.general.id)).toBe(
        availableBefore - 1,
      );

      const pending = await prisma.purchase.findUniqueOrThrow({
        where: {
          channel_idempotencyKey: {
            channel: 'WEB',
            idempotencyKey: COLLISION_KEY,
          },
        },
        include: { _count: { select: { tickets: true } } },
      });
      expect(pending.status).toBe('PENDING');
      expect(pending._count.tickets).toBe(0);

      chargeHold.release();
      const winnerPromise = loser.source === 'first' ? second : first;
      const winner = await withTimeout(
        winnerPromise,
        5_000,
        'the inserted purchase did not finish',
      );
      expect(winner.status).toBe(201);
      expect(winner.body.status).toBe('CONFIRMED');
      expect(winner.body.folio).toEqual(expect.stringMatching(FOLIO_PATTERN));
      expect(winner.body.tickets).toHaveLength(1);
      expect(chargesFor(charges, COLLISION_KEY)).toBe(1);
      expect(await purchaseCount(COLLISION_KEY)).toBe(1);
      expect(await availableOf(collisionSeat.general.id)).toBe(
        availableBefore - 1,
      );
      expect(
        await prisma.ticket.count({
          where: { ticketTypeId: collisionSeat.general.id },
        }),
      ).toBe(1);
    } finally {
      chargeHold.release();
      await lock.release().catch(() => undefined);
      await Promise.allSettled([first, second].filter(isPromise));
    }
  });
});

function isPromise(
  value: Promise<request.Response> | undefined,
): value is Promise<request.Response> {
  return value !== undefined;
}

function chargesFor(
  charges: readonly string[],
  idempotencyKey: string,
): number {
  return charges.filter((key) => key === idempotencyKey).length;
}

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

function holdTicketTypeLock(ticketTypeId: string): {
  acquired: Promise<void>;
  release: () => Promise<void>;
} {
  let resolveReleased: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    resolveReleased = resolve;
  });
  let resolveAcquired: () => void = () => undefined;
  const acquired = new Promise<void>((resolve) => {
    resolveAcquired = resolve;
  });
  const done = prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM "TicketType" WHERE id = ${ticketTypeId}::uuid FOR UPDATE`;
      resolveAcquired();
      await released;
    },
    { maxWait: 5_000, timeout: 20_000 },
  );

  return {
    acquired: Promise.race([
      acquired,
      done.then(() => {
        throw new Error('Lock transaction finished before it was released');
      }),
    ]),
    release: () => {
      resolveReleased();
      return done;
    },
  };
}

async function waitForLockWaiters(minimum: number): Promise<void> {
  const deadline = Date.now() + 3_000;
  while (Date.now() < deadline) {
    const rows = await prisma.$queryRaw<
      Array<{ activity: number; tuples: number }>
    >`
      SELECT (
        SELECT COUNT(*)::int
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND wait_event_type = 'Lock'
      ) AS activity,
      (
        SELECT COUNT(*)::int
        FROM pg_locks
        WHERE granted = false
          AND locktype = 'tuple'
      ) AS tuples
    `;
    const waiting = Math.max(
      Number(rows[0]?.activity ?? 0),
      Number(rows[0]?.tuples ?? 0),
    );
    if (waiting >= minimum) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`expected at least ${minimum} lock waiters`);
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function purchase(
  tripId: string,
  ticketTypeId: string,
  passengerName: string,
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

async function purchaseCount(idempotencyKey: string): Promise<number> {
  return prisma.purchase.count({ where: { idempotencyKey } });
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
  capacity: number;
}): Promise<Seat> {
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
            capacity: input.capacity,
            available: input.capacity,
          },
        ],
      },
    },
    include: { ticketTypes: true },
  });
  const general = trip.ticketTypes[0];
  if (!general) {
    throw new Error('missing ticket type General');
  }
  return { trip, general };
}

function hoursFromNow(hours: number): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}
