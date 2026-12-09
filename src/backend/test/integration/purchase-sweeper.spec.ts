import { INestApplication } from '@nestjs/common';
import { PrismaClient, type TicketType, type Trip } from '@prisma/client';
import { createTestApp } from '../create-test-app';

const SWEEP_MARGIN_MS = 30_000;
const DEFAULT_PAYMENT_TIMEOUT_MS = 5_000;
const GENERAL_PRICE_CENTS = 65_000;
const PREFERENTE_PRICE_CENTS = 95_000;
const STALE_FOLIO = 'K7XM4QPA';
const RECENT_FOLIO = 'ABCDEFGH';
const CONFIRMED_FOLIO = 'HGFEDCBA';

const prisma = new PrismaClient();

interface TripSeat {
  trip: Trip;
  general: TicketType;
  preferente?: TicketType;
}

describe('barrido de compras PENDING', () => {
  let app: INestApplication;
  let previousTimeout: string | undefined;
  let stale: TripSeat;
  let recent: TripSeat;
  let confirmed: TripSeat;
  let stalePurchaseId: string;
  let recentPurchaseId: string;
  let confirmedPurchaseId: string;

  beforeAll(async () => {
    previousTimeout = process.env.PAYMENT_TIMEOUT_MS;
    process.env.PAYMENT_TIMEOUT_MS = '60000';

    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: 'America/Merida' },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    const timeoutMs = paymentTimeoutMs();
    const now = Date.now();
    const staleCreatedAt = new Date(now - timeoutMs - SWEEP_MARGIN_MS - 5_000);
    const recentCreatedAt = new Date(now - timeoutMs - 15_000);

    stale = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(24),
      general: { capacity: 8, available: 6 },
      preferente: { capacity: 4, available: 3 },
    });
    recent = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(48),
      general: { capacity: 5, available: 4 },
    });
    confirmed = await createSeat({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: hoursFromNow(72),
      general: { capacity: 10, available: 7 },
    });

    stalePurchaseId = await createPurchase({
      folio: STALE_FOLIO,
      trip: stale,
      status: 'PENDING',
      idempotencyKey: 'stale-pending-rf58',
      createdAt: staleCreatedAt,
      lines: [
        {
          ticketType: stale.general,
          quantity: 2,
          unitPriceCents: GENERAL_PRICE_CENTS,
        },
        {
          ticketType: requiredPreferente(stale),
          quantity: 1,
          unitPriceCents: PREFERENTE_PRICE_CENTS,
        },
      ],
    });
    recentPurchaseId = await createPurchase({
      folio: RECENT_FOLIO,
      trip: recent,
      status: 'PENDING',
      idempotencyKey: 'recent-pending-rf58',
      createdAt: recentCreatedAt,
      lines: [
        {
          ticketType: recent.general,
          quantity: 1,
          unitPriceCents: GENERAL_PRICE_CENTS,
        },
      ],
    });
    confirmedPurchaseId = await createPurchase({
      folio: CONFIRMED_FOLIO,
      trip: confirmed,
      status: 'CONFIRMED',
      idempotencyKey: 'old-confirmed-rf58',
      createdAt: staleCreatedAt,
      lines: [
        {
          ticketType: confirmed.general,
          quantity: 3,
          unitPriceCents: GENERAL_PRICE_CENTS,
        },
      ],
    });

    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    if (previousTimeout === undefined) {
      delete process.env.PAYMENT_TIMEOUT_MS;
    } else {
      process.env.PAYMENT_TIMEOUT_MS = previousTimeout;
    }
    await prisma.$disconnect();
  });

  it('RF-58: una PENDING antigua se barre y devuelve sus lugares', async () => {
    const purchase = await prisma.purchase.findUnique({
      where: { id: stalePurchaseId },
    });
    const items = await prisma.purchaseItem.count({
      where: { purchaseId: stalePurchaseId },
    });
    const tickets = await prisma.ticket.count({
      where: { purchaseId: stalePurchaseId },
    });
    const kept = await prisma.purchase.findUniqueOrThrow({
      where: { id: confirmedPurchaseId },
    });

    expect(purchase).toBeNull();
    expect(items).toBe(0);
    expect(tickets).toBe(0);
    expect(await availableOf(stale.general.id)).toBe(8);
    expect(await availableOf(requiredPreferente(stale).id)).toBe(4);
    expect(kept.status).toBe('CONFIRMED');
    expect(kept.folio.trim()).toBe(CONFIRMED_FOLIO);
    expect(await availableOf(confirmed.general.id)).toBe(7);
  });

  it('una PENDING reciente no se toca', async () => {
    const purchase = await prisma.purchase.findUniqueOrThrow({
      where: { id: recentPurchaseId },
      include: { items: true },
    });

    expect(purchase.status).toBe('PENDING');
    expect(purchase.folio.trim()).toBe(RECENT_FOLIO);
    expect(purchase.items).toEqual([
      expect.objectContaining({
        ticketTypeId: recent.general.id,
        quantity: 1,
      }),
    ]);
    expect(await availableOf(recent.general.id)).toBe(4);
  });
});

function paymentTimeoutMs(): number {
  const parsed = Number(process.env.PAYMENT_TIMEOUT_MS);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_PAYMENT_TIMEOUT_MS;
  }
  return parsed;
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

async function createPurchase(input: {
  folio: string;
  trip: TripSeat;
  status: 'PENDING' | 'CONFIRMED';
  idempotencyKey: string;
  createdAt: Date;
  lines: {
    ticketType: TicketType;
    quantity: number;
    unitPriceCents: number;
  }[];
}): Promise<string> {
  const purchase = await prisma.purchase.create({
    data: {
      folio: input.folio,
      tripId: input.trip.trip.id,
      channel: 'WEB',
      status: input.status,
      idempotencyKey: input.idempotencyKey,
      requestHash: 'a'.repeat(64),
      contactName: 'ANA LÓPEZ',
      contactEmail: 'ana@gmail.com',
      totalCents: input.lines.reduce(
        (total, line) => total + line.unitPriceCents * line.quantity,
        0,
      ),
      createdAt: input.createdAt,
      items: {
        create: input.lines.map((line) => ({
          ticketTypeId: line.ticketType.id,
          quantity: line.quantity,
          unitPriceCents: line.unitPriceCents,
        })),
      },
    },
  });
  return purchase.id;
}

function requiredPreferente(seat: TripSeat): TicketType {
  if (!seat.preferente) {
    throw new Error('missing Preferente ticket type');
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
