import { Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type WriteOutcome = { accepted: true } | { accepted: false; error: unknown };

async function writeOutcome(
  write: () => Promise<unknown>,
): Promise<WriteOutcome> {
  try {
    await write();
    return { accepted: true };
  } catch (error: unknown) {
    return { accepted: false, error };
  }
}

function assertCheckViolation(outcome: WriteOutcome, constraint: string): void {
  if (outcome.accepted) {
    throw new Error(
      'the database accepted a row that should violate a CHECK constraint',
    );
  }

  expect(outcome.error).toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
  if (!(outcome.error instanceof Prisma.PrismaClientUnknownRequestError)) {
    return;
  }

  expect(outcome.error.message).toContain('23514');
  expect(outcome.error.message).toContain(constraint);
}

async function createLocation(name: string) {
  return prisma.location.create({
    data: { name, timezone: 'America/Merida' },
  });
}

async function createTrip(
  originId: string,
  destinationId: string,
  maxTicketsPerPurchase = 10,
) {
  return prisma.trip.create({
    data: {
      originId,
      destinationId,
      departureAt: new Date('2026-12-10T15:00:00.000Z'),
      maxTicketsPerPurchase,
    },
  });
}

describe('restricciones CHECK', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('RF-27: la base rechaza available negativo', async () => {
    const origin = await createLocation('RF-27 origin negative');
    const destination = await createLocation('RF-27 destination negative');
    const trip = await createTrip(origin.id, destination.id);

    const outcome = await writeOutcome(() =>
      prisma.ticketType.create({
        data: {
          tripId: trip.id,
          name: 'General',
          priceCents: 65000,
          capacity: 30,
          available: -1,
        },
      }),
    );

    assertCheckViolation(outcome, 'TicketType_available_non_negative_check');
  });

  it('RF-27: la base rechaza available mayor que capacity', async () => {
    const origin = await createLocation('RF-27 origin over capacity');
    const destination = await createLocation('RF-27 destination over capacity');
    const trip = await createTrip(origin.id, destination.id);

    const outcome = await writeOutcome(() =>
      prisma.ticketType.create({
        data: {
          tripId: trip.id,
          name: 'General',
          priceCents: 65000,
          capacity: 30,
          available: 31,
        },
      }),
    );

    assertCheckViolation(outcome, 'TicketType_available_capacity_check');
  });

  it('RF-8: la base rechaza precio cero', async () => {
    const origin = await createLocation('RF-8 origin zero price');
    const destination = await createLocation('RF-8 destination zero price');
    const trip = await createTrip(origin.id, destination.id);

    const outcome = await writeOutcome(() =>
      prisma.ticketType.create({
        data: {
          tripId: trip.id,
          name: 'General',
          priceCents: 0,
          capacity: 30,
          available: 30,
        },
      }),
    );

    assertCheckViolation(outcome, 'TicketType_priceCents_check');
  });

  it('RF-8: la base rechaza capacidad cero', async () => {
    const origin = await createLocation('RF-8 origin zero capacity');
    const destination = await createLocation('RF-8 destination zero capacity');
    const trip = await createTrip(origin.id, destination.id);

    const outcome = await writeOutcome(() =>
      prisma.ticketType.create({
        data: {
          tripId: trip.id,
          name: 'General',
          priceCents: 65000,
          capacity: 0,
          available: 0,
        },
      }),
    );

    assertCheckViolation(outcome, 'TicketType_capacity_check');
  });

  it('la base rechaza un viaje con origen igual a destino', async () => {
    const place = await createLocation('same origin and destination');

    const outcome = await writeOutcome(() => createTrip(place.id, place.id));

    assertCheckViolation(outcome, 'Trip_originId_destinationId_check');
  });

  it('la base rechaza maxTicketsPerPurchase en cero', async () => {
    const origin = await createLocation('max tickets origin');
    const destination = await createLocation('max tickets destination');

    const outcome = await writeOutcome(() =>
      createTrip(origin.id, destination.id, 0),
    );

    assertCheckViolation(outcome, 'Trip_maxTicketsPerPurchase_check');
  });

  it('la base rechaza una partida con cantidad cero', async () => {
    const origin = await createLocation('quantity origin');
    const destination = await createLocation('quantity destination');
    const trip = await createTrip(origin.id, destination.id);
    const ticketType = await prisma.ticketType.create({
      data: {
        tripId: trip.id,
        name: 'General',
        priceCents: 65000,
        capacity: 30,
        available: 30,
      },
    });
    const purchase = await prisma.purchase.create({
      data: {
        folio: 'QTY00001',
        tripId: trip.id,
        channel: 'WEB',
        status: 'PENDING',
        idempotencyKey: 'quantity-zero',
        requestHash: 'hash',
        contactName: 'Ana Ruiz',
        contactEmail: 'ana@example.com',
        totalCents: 0,
      },
    });

    const outcome = await writeOutcome(() =>
      prisma.purchaseItem.create({
        data: {
          purchaseId: purchase.id,
          ticketTypeId: ticketType.id,
          quantity: 0,
          unitPriceCents: 65000,
        },
      }),
    );

    assertCheckViolation(outcome, 'PurchaseItem_quantity_check');
  });
});
