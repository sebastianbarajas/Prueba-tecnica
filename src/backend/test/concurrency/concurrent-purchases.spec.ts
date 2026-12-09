import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import request from 'supertest';
import {
  type PaymentChargeResult,
  type PaymentGateway,
} from '../../src/payments/payment-gateway';
import { createTestApp } from '../create-test-app';

const SIMULTANEOUS_PURCHASES = 30;
const SINGLE_TYPE_CAPACITY = 5;
const MIXED_GENERAL_CAPACITY = 5;
const MIXED_PREFERENTE_CAPACITY = 3;
const GENERAL_PRICE_CENTS = 65_000;
const PREFERENTE_PRICE_CENTS = 95_000;
const PAYMENT_TOKEN = 'tok_simulated';
const SAME_KEY = 'same-key-01';
const FOLIO_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const WEB_ROUTE = '/api/web/purchases';
const POS_ROUTE = '/api/pos/purchases';
const READY_TIMEOUT_MS = 10_000;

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

interface PurchaseRequest {
  route: string;
  idempotencyKey: string;
  body: PurchaseBody;
}

interface PurchaseResult {
  folio: string;
  status: 'CONFIRMED' | 'REJECTED';
  channel: 'WEB' | 'POS';
}

interface Seat {
  trip: Trip;
  general: TicketType;
  preferente?: TicketType;
}

class ChargeGate {
  entered = 0;
  private readonly opened: Promise<void>;
  private release: () => void = () => undefined;

  constructor(private readonly prefix: string) {
    this.opened = new Promise((resolve) => {
      this.release = resolve;
    });
  }

  async wait(idempotencyKey: string): Promise<void> {
    if (!idempotencyKey.startsWith(this.prefix)) {
      return;
    }
    this.entered += 1;
    await this.opened;
  }

  open(): void {
    this.release();
  }
}

describe('compras simultáneas por ambos canales', () => {
  let app: INestApplication;
  let singleType: Seat;
  let mixed: Seat;
  let sameKey: Seat;
  let invariant: Seat;
  let activeGate: ChargeGate | undefined;
  let previousTimeout: string | undefined;
  const charges: string[] = [];

  const paymentGateway: PaymentGateway = {
    charge: async (input) => {
      charges.push(input.idempotencyKey);
      if (activeGate) {
        await activeGate.wait(input.idempotencyKey);
      }
      const outcome: PaymentChargeResult = input.idempotencyKey.includes(
        '-decline-',
      )
        ? 'DECLINED'
        : 'APPROVED';
      return outcome;
    },
  };

  beforeAll(async () => {
    previousTimeout = process.env.PAYMENT_TIMEOUT_MS;
    process.env.PAYMENT_TIMEOUT_MS = '30000';

    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: 'America/Merida' },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    singleType = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(24),
      general: { capacity: SINGLE_TYPE_CAPACITY },
    });
    mixed = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(48),
      general: { capacity: MIXED_GENERAL_CAPACITY },
      preferente: { capacity: MIXED_PREFERENTE_CAPACITY },
    });
    sameKey = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(72),
      general: { capacity: SIMULTANEOUS_PURCHASES },
    });
    invariant = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(96),
      general: { capacity: SIMULTANEOUS_PURCHASES },
    });
    app = await createTestApp({ paymentGateway });
  });

  afterAll(async () => {
    activeGate?.open();
    await app.close();
    await prisma.$disconnect();
    if (previousTimeout === undefined) {
      delete process.env.PAYMENT_TIMEOUT_MS;
    } else {
      process.env.PAYMENT_TIMEOUT_MS = previousTimeout;
    }
  });

  it('RNF-1/RF-27: exactamente 5 confirmadas, available = 0, 5 boletos, el resto 409', async () => {
    const requests = splitAcrossChannels({
      count: SIMULTANEOUS_PURCHASES,
      prefix: 'cap',
      body: singlePurchase(singleType.trip.id, singleType.general.id),
    });

    const responses = await runHeld({
      app,
      prefix: 'cap-',
      requests,
      assignGate: (gate) => {
        activeGate = gate;
      },
      ready: async (gate, finished) => {
        await waitUntil('5 apartadas y el resto rechazado', async () => {
          const pending = await pendingCount(singleType.trip.id);
          return gate.entered === 5 && pending === 5 && finished() === 25;
        });
        const held = await ticketTypeOf(singleType.general.id);
        expect(held.available).toBe(0);
        expect(await ticketCount(singleType.general.id)).toBe(0);
      },
    });

    expect(channelSplit(requests)).toEqual({ web: 15, pos: 15 });
    expect(statusCounts(responses)).toEqual({ 201: 5, 409: 25 });
    let confirmed = 0;
    responses.forEach((response, index) => {
      if (response.status === 409) {
        expectInsufficientCapacity(response);
        return;
      }
      const purchase = readPurchase(response);
      expect(purchase).toEqual({
        folio: expect.stringMatching(FOLIO_PATTERN),
        status: 'CONFIRMED',
        channel: expectedChannel(requests[index].route),
      });
      expect(responseTicketCount(response)).toBe(1);
      confirmed += 1;
    });
    expect(confirmed).toBe(5);
    expect(new Set(foliosOf(responses)).size).toBe(5);

    const purchases = await purchasesOf(singleType.trip.id);
    expect(purchases).toHaveLength(5);
    expect(purchases.every((purchase) => purchase.status === 'CONFIRMED')).toBe(
      true,
    );
    expect(purchases.every((purchase) => purchase.tickets.length === 1)).toBe(
      true,
    );
    expect(await ticketCount(singleType.general.id)).toBe(5);
    const sold = await ticketTypeOf(singleType.general.id);
    expect(sold.available).toBe(0);
    expect(sold.available + (await ticketCount(singleType.general.id))).toBe(
      sold.capacity,
    );
    expect(chargeCount(charges, 'cap-')).toBe(5);
  });

  it('RF-27: compras mixtas sin interbloqueo ni sobreventa', async () => {
    const preferente = requirePreferente(mixed);
    const requests = splitAcrossChannels({
      count: SIMULTANEOUS_PURCHASES,
      prefix: 'mix',
      body: singlePurchase(mixed.trip.id, mixed.general.id),
    }).map((entry, index) => ({
      ...entry,
      body: mixedPurchase(
        mixed.trip.id,
        mixed.general.id,
        preferente.id,
        index % 2 === 1,
      ),
    }));

    const responses = await runHeld({
      app,
      prefix: 'mix-',
      requests,
      assignGate: (gate) => {
        activeGate = gate;
      },
      ready: async (gate, finished) => {
        await waitUntil('3 mixtas apartadas sin interbloqueo', async () => {
          const pending = await pendingCount(mixed.trip.id);
          return gate.entered === 3 && pending === 3 && finished() === 27;
        });
        const general = await ticketTypeOf(mixed.general.id);
        const heldPreferente = await ticketTypeOf(preferente.id);
        expect(general.available).toBe(2);
        expect(heldPreferente.available).toBe(0);
        expect(await ticketCount(mixed.general.id)).toBe(0);
        expect(await ticketCount(preferente.id)).toBe(0);
      },
    });

    expect(channelSplit(requests)).toEqual({ web: 15, pos: 15 });
    expect(statusCounts(responses)).toEqual({ 201: 3, 409: 27 });
    let confirmed = 0;
    responses.forEach((response, index) => {
      if (response.status === 409) {
        expectInsufficientCapacity(response);
        return;
      }
      expect(readPurchase(response)).toEqual({
        folio: expect.stringMatching(FOLIO_PATTERN),
        status: 'CONFIRMED',
        channel: expectedChannel(requests[index].route),
      });
      expect(responseTicketCount(response)).toBe(2);
      confirmed += 1;
    });
    expect(confirmed).toBe(3);

    const purchases = await purchasesOf(mixed.trip.id);
    expect(purchases).toHaveLength(3);
    expect(purchases.every((purchase) => purchase.status === 'CONFIRMED')).toBe(
      true,
    );
    expect(purchases.every((purchase) => purchase.tickets.length === 2)).toBe(
      true,
    );
    expect(await ticketCount(mixed.general.id)).toBe(3);
    expect(await ticketCount(preferente.id)).toBe(3);
    const general = await ticketTypeOf(mixed.general.id);
    const soldPreferente = await ticketTypeOf(preferente.id);
    expect(general.available).toBe(2);
    expect(soldPreferente.available).toBe(0);
    expect(general.available + (await ticketCount(mixed.general.id))).toBe(
      general.capacity,
    );
    expect(soldPreferente.available + (await ticketCount(preferente.id))).toBe(
      soldPreferente.capacity,
    );
    expect(general.available).toBeGreaterThanOrEqual(0);
    expect(soldPreferente.available).toBeGreaterThanOrEqual(0);
    expect(chargeCount(charges, 'mix-')).toBe(3);
  });

  it('RF-31: misma clave simultánea → una sola compra', async () => {
    const requests = Array.from({ length: SIMULTANEOUS_PURCHASES }, () => ({
      route: WEB_ROUTE,
      idempotencyKey: SAME_KEY,
      body: singlePurchase(sameKey.trip.id, sameKey.general.id),
    }));

    const responses = await runHeld({
      app,
      prefix: SAME_KEY,
      requests,
      assignGate: (gate) => {
        activeGate = gate;
      },
      ready: async (gate, finished) => {
        await waitUntil('una sola compra en cobro', async () => {
          const pending = await pendingCount(sameKey.trip.id);
          return gate.entered === 1 && pending === 1 && finished() === 29;
        });
        const held = await ticketTypeOf(sameKey.general.id);
        expect(held.available).toBe(SIMULTANEOUS_PURCHASES - 1);
        expect(await ticketCount(sameKey.general.id)).toBe(0);
      },
    });

    expect(statusCounts(responses)).toEqual({ 201: 1, 409: 29 });
    const confirmed = responses.filter((response) => response.status === 201);
    const purchase = readPurchase(confirmed[0]);
    expect(purchase).toEqual({
      folio: expect.stringMatching(FOLIO_PATTERN),
      status: 'CONFIRMED',
      channel: 'WEB',
    });
    expect(responseTicketCount(confirmed[0])).toBe(1);
    for (const response of responses) {
      if (response.status === 409) {
        expectIdempotencyInProgress(response);
      }
    }

    const purchases = await purchasesOf(sameKey.trip.id);
    expect(purchases).toHaveLength(1);
    expect(purchases[0]?.status).toBe('CONFIRMED');
    expect(purchases[0]?.idempotencyKey).toBe(SAME_KEY);
    expect(purchases[0]?.tickets).toHaveLength(1);
    expect(purchases[0]?.folio.trim()).toBe(purchase?.folio);
    const sold = await ticketTypeOf(sameKey.general.id);
    expect(sold.available).toBe(SIMULTANEOUS_PURCHASES - 1);
    expect(sold.available + (await ticketCount(sameKey.general.id))).toBe(
      sold.capacity,
    );
    expect(charges.filter((key) => key === SAME_KEY)).toHaveLength(1);
  });

  it('RNF-2: invariante del contador', async () => {
    const requests = Array.from(
      { length: SIMULTANEOUS_PURCHASES },
      (_, index) => {
        const decline = index % 2 === 0;
        return {
          route: decline ? WEB_ROUTE : POS_ROUTE,
          idempotencyKey: decline
            ? `inv-decline-${pad(index)}`
            : `inv-approve-${pad(index)}`,
          body: singlePurchase(invariant.trip.id, invariant.general.id),
        };
      },
    );

    const responses = await runHeld({
      app,
      prefix: 'inv-',
      requests,
      assignGate: (gate) => {
        activeGate = gate;
      },
      ready: async (gate, finished) => {
        await waitUntil('todas apartadas antes de confirmar', async () => {
          const pending = await pendingCount(invariant.trip.id);
          return (
            gate.entered === SIMULTANEOUS_PURCHASES &&
            pending === SIMULTANEOUS_PURCHASES &&
            finished() === 0
          );
        });
        const held = await ticketTypeOf(invariant.general.id);
        expect(held.available).toBe(0);
        expect(await ticketCount(invariant.general.id)).toBe(0);
      },
    });

    expect(channelSplit(requests)).toEqual({ web: 15, pos: 15 });
    expect(statusCounts(responses)).toEqual({ 201: SIMULTANEOUS_PURCHASES });
    responses.forEach((response, index) => {
      const decline = requests[index].idempotencyKey.includes('-decline-');
      expect(readPurchase(response)).toEqual({
        folio: expect.stringMatching(FOLIO_PATTERN),
        status: decline ? 'REJECTED' : 'CONFIRMED',
        channel: expectedChannel(requests[index].route),
      });
      expect(responseTicketCount(response)).toBe(decline ? 0 : 1);
    });

    const purchases = await purchasesOf(invariant.trip.id);
    expect(purchases).toHaveLength(SIMULTANEOUS_PURCHASES);
    expect(
      purchases.filter((purchase) => purchase.status === 'CONFIRMED'),
    ).toHaveLength(15);
    expect(
      purchases.filter((purchase) => purchase.status === 'REJECTED'),
    ).toHaveLength(15);
    expect(purchases.some((purchase) => purchase.status === 'PENDING')).toBe(
      false,
    );
    for (const purchase of purchases) {
      const quantity = purchase.items.reduce(
        (sum, item) => sum + item.quantity,
        0,
      );
      expect(purchase.tickets).toHaveLength(
        purchase.status === 'CONFIRMED' ? quantity : 0,
      );
    }
    const sold = await ticketTypeOf(invariant.general.id);
    const confirmedTickets = await ticketCount(invariant.general.id);
    expect(confirmedTickets).toBe(15);
    expect(sold.available).toBe(15);
    expect(sold.available + confirmedTickets).toBe(sold.capacity);
    expect(sold.available).toBeGreaterThanOrEqual(0);
    expect(sold.available).toBeLessThanOrEqual(sold.capacity);
    expect(chargeCount(charges, 'inv-')).toBe(SIMULTANEOUS_PURCHASES);
  });
});

async function runHeld(input: {
  app: INestApplication;
  prefix: string;
  requests: PurchaseRequest[];
  assignGate: (gate: ChargeGate | undefined) => void;
  ready: (gate: ChargeGate, finished: () => number) => Promise<void>;
}): Promise<request.Response[]> {
  const gate = new ChargeGate(input.prefix);
  input.assignGate(gate);
  let finished = 0;
  const responses = Promise.all(
    input.requests.map(async (entry) => {
      const response = await request(input.app.getHttpServer())
        .post(entry.route)
        .set('Idempotency-Key', entry.idempotencyKey)
        .send(entry.body);
      finished += 1;
      return response;
    }),
  );
  try {
    await input.ready(gate, () => finished);
    gate.open();
    return await responses;
  } finally {
    gate.open();
    input.assignGate(undefined);
    await responses;
  }
}

async function waitUntil(
  label: string,
  predicate: () => Promise<boolean>,
): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await predicate()) {
      return;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  }
  throw new Error(`timed out waiting for ${label}`);
}

function splitAcrossChannels(input: {
  count: number;
  prefix: string;
  body: PurchaseBody;
}): PurchaseRequest[] {
  return Array.from({ length: input.count }, (_, index) => ({
    route: index % 2 === 0 ? WEB_ROUTE : POS_ROUTE,
    idempotencyKey: `${input.prefix}-${index % 2 === 0 ? 'web' : 'pos'}-${pad(index)}`,
    body: input.body,
  }));
}

function channelSplit(requests: PurchaseRequest[]): {
  web: number;
  pos: number;
} {
  return {
    web: requests.filter((entry) => entry.route === WEB_ROUTE).length,
    pos: requests.filter((entry) => entry.route === POS_ROUTE).length,
  };
}

function singlePurchase(tripId: string, ticketTypeId: string): PurchaseBody {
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

function mixedPurchase(
  tripId: string,
  generalId: string,
  preferenteId: string,
  preferenteFirst: boolean,
): PurchaseBody {
  const general = {
    ticketTypeId: generalId,
    quantity: 1,
    passengerNames: ['Ana López'],
  };
  const preferente = {
    ticketTypeId: preferenteId,
    quantity: 1,
    passengerNames: ['Luis Pérez'],
  };
  return {
    tripId,
    contact: { name: 'Ana López', email: 'ana@gmail.com' },
    items: preferenteFirst ? [preferente, general] : [general, preferente],
    payment: { token: PAYMENT_TOKEN },
  };
}

function statusCounts(responses: request.Response[]): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const response of responses) {
    counts[response.status] = (counts[response.status] ?? 0) + 1;
  }
  return counts;
}

function expectInsufficientCapacity(response: request.Response): void {
  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: {
      code: 'INSUFFICIENT_CAPACITY',
      message: 'No hay cupo suficiente.',
    },
  });
  expect(JSON.stringify(response.body)).not.toContain('stack');
}

function expectIdempotencyInProgress(response: request.Response): void {
  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: {
      code: 'IDEMPOTENCY_IN_PROGRESS',
      message: 'Hay una compra en curso con esta clave.',
    },
  });
  expect(JSON.stringify(response.body)).not.toContain('stack');
}

function readPurchase(response: request.Response): PurchaseResult | undefined {
  if (response.status !== 201) {
    return undefined;
  }
  const body: unknown = response.body;
  if (!isRecord(body)) {
    return undefined;
  }
  const { folio, status, channel } = body;
  if (typeof folio !== 'string') {
    return undefined;
  }
  if (status !== 'CONFIRMED' && status !== 'REJECTED') {
    return undefined;
  }
  if (channel !== 'WEB' && channel !== 'POS') {
    return undefined;
  }
  return { folio, status, channel };
}

function responseTicketCount(response: request.Response): number {
  const body: unknown = response.body;
  if (!isRecord(body) || !('tickets' in body)) {
    return 0;
  }
  return Array.isArray(body.tickets) ? body.tickets.length : 0;
}

function foliosOf(responses: request.Response[]): string[] {
  return responses.flatMap((response) => {
    const purchase = readPurchase(response);
    return purchase ? [purchase.folio] : [];
  });
}

function expectedChannel(route: string): 'WEB' | 'POS' {
  return route === WEB_ROUTE ? 'WEB' : 'POS';
}

function chargeCount(charges: string[], prefix: string): number {
  return charges.filter((key) => key.startsWith(prefix)).length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function pad(index: number): string {
  return String(index).padStart(2, '0');
}

async function pendingCount(tripId: string): Promise<number> {
  return prisma.purchase.count({
    where: { tripId, status: 'PENDING' },
  });
}

async function ticketCount(ticketTypeId: string): Promise<number> {
  return prisma.ticket.count({
    where: {
      ticketTypeId,
      purchase: { status: 'CONFIRMED' },
    },
  });
}

async function ticketTypeOf(ticketTypeId: string): Promise<TicketType> {
  return prisma.ticketType.findUniqueOrThrow({
    where: { id: ticketTypeId },
  });
}

async function purchasesOf(tripId: string) {
  return prisma.purchase.findMany({
    where: { tripId },
    include: { tickets: true, items: true },
  });
}

async function createSeat(input: {
  originId: string;
  destinationId: string;
  departureAt: Date;
  general: { capacity: number };
  preferente?: { capacity: number };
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
            capacity: input.general.capacity,
            available: input.general.capacity,
          },
          ...(input.preferente
            ? [
                {
                  name: 'Preferente',
                  priceCents: PREFERENTE_PRICE_CENTS,
                  capacity: input.preferente.capacity,
                  available: input.preferente.capacity,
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

function requirePreferente(seat: Seat): TicketType {
  if (!seat.preferente) {
    throw new Error('missing preferente ticket type');
  }
  return seat.preferente;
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
