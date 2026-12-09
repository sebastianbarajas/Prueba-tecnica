import { PrismaClient } from '@prisma/client';
import { seedIfEmpty } from '../../../database/seed';

const prisma = new PrismaClient();
const HOUR_MS = 60 * 60 * 1000;
const CLOCK_TOLERANCE_MS = 5_000;

type TripRow = {
  id: string;
  departureAt: Date;
  maxTicketsPerPurchase: number;
  origin: { name: string; timezone: string };
  destination: { name: string };
  ticketTypes: Array<{
    name: string;
    priceCents: number;
    capacity: number;
    available: number;
  }>;
};

type ClockRow = { merida: string; cancun: string };
type DayRow = { day: string };
type BalanceRow = {
  available: number;
  capacity: number;
  confirmed: number;
  pending: number;
};

let seededAt = new Date(0);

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
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

function localTime(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${read('hour')}:${read('minute')}`;
}

function routeOf(trip: TripRow): string {
  return `${trip.origin.name}→${trip.destination.name}`;
}

function typeNamed(trip: TripRow, name: string) {
  return trip.ticketTypes.find((ticketType) => ticketType.name === name);
}

function isStandardOpen(trip: TripRow): boolean {
  const general = typeNamed(trip, 'General');
  const preferente = typeNamed(trip, 'Preferente');
  return (
    trip.ticketTypes.length === 2 &&
    general?.priceCents === 65_000 &&
    general.capacity === 30 &&
    general.available === 30 &&
    preferente?.priceCents === 95_000 &&
    preferente.capacity === 10 &&
    preferente.available === 10
  );
}

describe('seed', () => {
  beforeAll(async () => {
    seededAt = new Date();
    await expect(seedIfEmpty(prisma)).resolves.toBe('seeded');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('RF-8: cada viaje sembrado tiene al menos un tipo', async () => {
    const locations = await prisma.location.findMany();
    const trips = (await prisma.trip.findMany({
      include: { origin: true, destination: true, ticketTypes: true },
    })) as TripRow[];

    expect(locations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Mérida',
          timezone: 'America/Merida',
        }),
        expect.objectContaining({
          name: 'Campeche',
          timezone: 'America/Merida',
        }),
        expect.objectContaining({
          name: 'Cancún',
          timezone: 'America/Cancun',
        }),
      ]),
    );
    expect(locations).toHaveLength(3);
    expect(trips).toHaveLength(47);
    expect(trips.every((trip) => trip.ticketTypes.length >= 1)).toBe(true);
    expect(
      trips.every((trip) => trip.origin.name !== trip.destination.name),
    ).toBe(true);

    const routes = [...new Set(trips.map(routeOf))].sort();
    expect(routes).toEqual(
      [
        'Campeche→Cancún',
        'Campeche→Mérida',
        'Cancún→Mérida',
        'Mérida→Campeche',
        'Mérida→Cancún',
      ].sort(),
    );

    const generalOnly = trips.filter(
      (trip) =>
        routeOf(trip) === 'Campeche→Mérida' &&
        trip.ticketTypes.length === 1 &&
        typeNamed(trip, 'General')?.priceCents === 65_000 &&
        typeNamed(trip, 'General')?.capacity === 30 &&
        typeNamed(trip, 'General')?.available === 30,
    );
    expect(generalOnly).toHaveLength(7);

    const lowCapacity = trips.filter((trip) => {
      const general = typeNamed(trip, 'General');
      const preferente = typeNamed(trip, 'Preferente');
      return (
        routeOf(trip) === 'Mérida→Cancún' &&
        general?.capacity === 2 &&
        general.available === 2 &&
        general.priceCents === 65_000 &&
        preferente?.capacity === 1 &&
        preferente.available === 1 &&
        preferente.priceCents === 95_000
      );
    });
    expect(lowCapacity).toHaveLength(1);
    expect(localTime(lowCapacity[0].departureAt, 'America/Merida')).toBe(
      '11:00',
    );

    const standard = trips.filter(isStandardOpen);
    expect(standard.length).toBe(trips.length - generalOnly.length - 2);

    const today = localDate(seededAt, 'America/Merida');
    const morning = await prisma.$queryRaw<DayRow[]>`
      SELECT to_char(
        t."departureAt" AT TIME ZONE 'America/Merida',
        'YYYY-MM-DD'
      ) AS day
      FROM "Trip" t
      INNER JOIN "Location" o ON o.id = t."originId"
      INNER JOIN "Location" d ON d.id = t."destinationId"
      WHERE o.name = 'Mérida'
        AND d.name = 'Cancún'
        AND (t."departureAt" AT TIME ZONE 'America/Merida')::time = TIME '08:30'
      ORDER BY day
    `;
    const expectedDays = Array.from({ length: 7 }, (_, index) =>
      addCalendarDays(today, index + 1),
    );
    expect(morning.map((row) => row.day)).toEqual(expectedDays);

    const afternoon = await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count
      FROM "Trip" t
      INNER JOIN "Location" o ON o.id = t."originId"
      INNER JOIN "Location" d ON d.id = t."destinationId"
      WHERE o.name = 'Mérida'
        AND d.name = 'Cancún'
        AND (t."departureAt" AT TIME ZONE 'America/Merida')::time = TIME '14:00'
    `;
    expect(Number(afternoon[0]?.count)).toBe(7);

    const midnight = await prisma.$queryRaw<ClockRow[]>`
      SELECT
        to_char(
          t."departureAt" AT TIME ZONE 'America/Merida',
          'YYYY-MM-DD HH24:MI'
        ) AS merida,
        to_char(
          t."departureAt" AT TIME ZONE 'America/Cancun',
          'YYYY-MM-DD HH24:MI'
        ) AS cancun
      FROM "Trip" t
      INNER JOIN "Location" o ON o.id = t."originId"
      INNER JOIN "Location" d ON d.id = t."destinationId"
      WHERE o.name = 'Mérida'
        AND d.name = 'Cancún'
        AND (t."departureAt" AT TIME ZONE 'America/Merida')::time = TIME '23:30'
    `;
    const dayOne = addCalendarDays(today, 1);
    expect(midnight).toEqual([
      {
        merida: `${dayOne} 23:30`,
        cancun: `${addCalendarDays(dayOne, 1)} 00:30`,
      },
    ]);
  });

  it('RF-10: máximo por defecto 10', async () => {
    const trips = await prisma.trip.findMany();

    expect(trips.length).toBeGreaterThan(0);
    expect(trips.every((trip) => trip.maxTicketsPerPurchase === 10)).toBe(true);
  });

  it('invariante del contador en los datos sembrados', async () => {
    const rows = await prisma.$queryRaw<BalanceRow[]>`
      SELECT
        tt.available,
        tt.capacity,
        (
          SELECT COUNT(*)::int
          FROM "Ticket" tk
          INNER JOIN "Purchase" p ON p.id = tk."purchaseId"
          WHERE tk."ticketTypeId" = tt.id
            AND p.status = 'CONFIRMED'
        ) AS confirmed,
        (
          SELECT COALESCE(SUM(pi.quantity), 0)::int
          FROM "PurchaseItem" pi
          INNER JOIN "Purchase" p ON p.id = pi."purchaseId"
          WHERE pi."ticketTypeId" = tt.id
            AND p.status = 'PENDING'
        ) AS pending
      FROM "TicketType" tt
    `;

    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every(
        (row) =>
          Number(row.available) +
            Number(row.confirmed) +
            Number(row.pending) ===
          Number(row.capacity),
      ),
    ).toBe(true);
    expect(
      rows.some(
        (row) =>
          Number(row.available) === 0 &&
          Number(row.confirmed) === Number(row.capacity) &&
          Number(row.pending) === 0,
      ),
    ).toBe(true);
  });

  it('RF-5: el viaje agotado sembrado incluye sus compras confirmadas', async () => {
    const purchases = await prisma.purchase.findMany({
      include: {
        items: { include: { ticketType: true } },
        tickets: true,
        trip: {
          include: { origin: true, destination: true, ticketTypes: true },
        },
      },
    });

    expect(purchases).toHaveLength(5);
    expect(new Set(purchases.map((purchase) => purchase.tripId)).size).toBe(1);

    const trip = purchases[0]?.trip;
    expect(trip?.origin.name).toBe('Mérida');
    expect(trip?.destination.name).toBe('Cancún');
    expect(localTime(trip?.departureAt ?? new Date(0), 'America/Merida')).toBe(
      '16:00',
    );
    expect(
      trip?.ticketTypes.every((ticketType) => ticketType.available === 0),
    ).toBe(true);

    const byFolio = new Map(
      purchases.map((purchase) => [purchase.folio.trim(), purchase]),
    );
    const generalBatches: Array<[string, number]> = [
      ['K7XM4QPA', 2],
      ['C2NP4QR3', 10],
      ['D3NP4QR4', 10],
      ['E4NP4QR5', 8],
    ];
    for (const [folio, quantity] of generalBatches) {
      const purchase = byFolio.get(folio);
      expect(purchase?.status).toBe('CONFIRMED');
      expect(purchase?.channel).toBe('WEB');
      expect(purchase?.contactName).toBe('PASAJERO DE EJEMPLO');
      expect(purchase?.contactEmail).toBe('pasajero@example.com');
      expect(purchase?.totalCents).toBe(65_000 * quantity);
      expect(purchase?.items).toEqual([
        expect.objectContaining({
          quantity,
          unitPriceCents: 65_000,
          ticketType: expect.objectContaining({ name: 'General' }),
        }),
      ]);
      expect(purchase?.tickets).toHaveLength(quantity);
    }

    const preferente = byFolio.get('F5NP4QR6');
    expect(preferente?.status).toBe('CONFIRMED');
    expect(preferente?.totalCents).toBe(95_000 * 10);
    expect(preferente?.items).toEqual([
      expect.objectContaining({
        quantity: 10,
        unitPriceCents: 95_000,
        ticketType: expect.objectContaining({ name: 'Preferente' }),
      }),
    ]);
    expect(preferente?.tickets).toHaveLength(10);

    const reference = byFolio.get('K7XM4QPA');
    expect(
      reference?.tickets.map((ticket) => ticket.passengerName).sort(),
    ).toEqual(['GENERAL 1', 'GENERAL 2']);
  });

  it('RF-3: el seed incluye un viaje que sale en dos horas y otro que ya salió', async () => {
    const trips = (await prisma.trip.findMany({
      include: { origin: true, destination: true, ticketTypes: true },
    })) as TripRow[];
    const relative = trips.filter(
      (trip) =>
        routeOf(trip) === 'Mérida→Campeche' &&
        localTime(trip.departureAt, 'America/Merida') !== '08:30',
    );

    const upcoming = relative.filter(
      (trip) =>
        Math.abs(
          trip.departureAt.getTime() - (seededAt.getTime() + 2 * HOUR_MS),
        ) < CLOCK_TOLERANCE_MS,
    );
    const departed = relative.filter(
      (trip) =>
        Math.abs(
          trip.departureAt.getTime() - (seededAt.getTime() - 2 * HOUR_MS),
        ) < CLOCK_TOLERANCE_MS,
    );

    expect(upcoming).toHaveLength(1);
    expect(departed).toHaveLength(1);
    expect(isStandardOpen(upcoming[0])).toBe(true);
    expect(isStandardOpen(departed[0])).toBe(true);
    expect(upcoming[0].departureAt.getTime()).toBeGreaterThan(
      seededAt.getTime(),
    );
    expect(departed[0].departureAt.getTime()).toBeLessThan(seededAt.getTime());
  });

  it('el seed no vuelve a cargar si la base ya tiene datos', async () => {
    const tripsBefore = await prisma.trip.count();
    const purchasesBefore = await prisma.purchase.count();

    await expect(seedIfEmpty(prisma)).resolves.toBe('skipped');

    expect(await prisma.trip.count()).toBe(tripsBefore);
    expect(await prisma.purchase.count()).toBe(purchasesBefore);
  });
});
