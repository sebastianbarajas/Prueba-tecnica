import { INestApplication } from '@nestjs/common';
import { PrismaClient, TicketType } from '@prisma/client';
import request from 'supertest';
import { createTestApp } from '../create-test-app';

const prisma = new PrismaClient();
const MERIDA_ZONE = 'America/Merida';
const CANCUN_ZONE = 'America/Cancun';
const MERIDA_OFFSET = '-06:00';
const CANCUN_OFFSET = '-05:00';

describe('forma del resultado de búsqueda', () => {
  let app: INestApplication;
  let originDay: string;
  let openTripId: string;
  let soldOutTripId: string;
  let partialTripId: string;
  let cancunTripId: string;
  let openGeneral: TicketType;
  let openPreferente: TicketType;

  beforeAll(async () => {
    originDay = addCalendarDays(localDate(new Date(), MERIDA_ZONE), 3);
    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: MERIDA_ZONE },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: CANCUN_ZONE },
    });

    const openTrip = await createTrip({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: new Date(`${originDay}T23:30:00${MERIDA_OFFSET}`),
      ticketTypes: [
        { name: 'General', priceCents: 65_000, capacity: 30, available: 12 },
        { name: 'Preferente', priceCents: 90_000, capacity: 10, available: 4 },
      ],
    });
    const soldOutTrip = await createTrip({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: new Date(`${originDay}T16:00:00${MERIDA_OFFSET}`),
      ticketTypes: [
        { name: 'General', priceCents: 65_000, capacity: 30, available: 0 },
        { name: 'Preferente', priceCents: 90_000, capacity: 10, available: 0 },
      ],
    });
    const partialTrip = await createTrip({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: new Date(`${originDay}T11:00:00${MERIDA_OFFSET}`),
      ticketTypes: [
        { name: 'General', priceCents: 65_000, capacity: 30, available: 0 },
        { name: 'Preferente', priceCents: 90_000, capacity: 10, available: 5 },
      ],
    });
    const cancunTrip = await createTrip({
      originId: cancun.id,
      destinationId: merida.id,
      departureAt: new Date(`${originDay}T09:15:00${CANCUN_OFFSET}`),
      ticketTypes: [
        { name: 'General', priceCents: 50_000, capacity: 20, available: 8 },
      ],
    });

    openTripId = openTrip.id;
    soldOutTripId = soldOutTrip.id;
    partialTripId = partialTrip.id;
    cancunTripId = cancunTrip.id;
    openGeneral = ticketTypeNamed(openTrip.ticketTypes, 'General');
    openPreferente = ticketTypeNamed(openTrip.ticketTypes, 'Preferente');
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-4: incluye tipos con precio y disponibles', async () => {
    const response = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: originDay,
    });
    const openTrip = findTrip(response.body, openTripId);

    expect(response.status).toBe(200);
    expect(openTrip).toEqual({
      id: openTripId,
      origin: 'Mérida',
      destination: 'Cancún',
      originTimezone: MERIDA_ZONE,
      departureAt: `${originDay}T23:30:00${MERIDA_OFFSET}`,
      soldOut: false,
      ticketTypes: [
        {
          id: openGeneral.id,
          name: 'General',
          priceCents: 65_000,
          available: 12,
        },
        {
          id: openPreferente.id,
          name: 'Preferente',
          priceCents: 90_000,
          available: 4,
        },
      ],
    });
  });

  it('RF-5: agotado solo si ningún tipo tiene lugares', async () => {
    const response = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: originDay,
    });
    const soldOutTrip = findTrip(response.body, soldOutTripId);
    const openTrip = findTrip(response.body, openTripId);

    expect(response.status).toBe(200);
    expect(soldOutTrip.soldOut).toBe(true);
    expect(soldOutTrip.ticketTypes.every((type) => type.available === 0)).toBe(
      true,
    );
    expect(openTrip.soldOut).toBe(false);
    expect(openTrip.ticketTypes.some((type) => type.available > 0)).toBe(true);
  });

  it('RF-9: viaje con generales agotados y preferentes libres no está agotado', async () => {
    const response = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: originDay,
    });
    const partialTrip = findTrip(response.body, partialTripId);

    expect(response.status).toBe(200);
    expect(partialTrip.soldOut).toBe(false);
    expect(partialTrip.ticketTypes).toEqual([
      expect.objectContaining({ name: 'General', available: 0 }),
      expect.objectContaining({ name: 'Preferente', available: 5 }),
    ]);
  });

  it('RF-6: hora con desfase del origen', async () => {
    const fromMerida = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: originDay,
    });
    const fromCancun = await search(app, {
      origin: 'Cancún',
      destination: 'Mérida',
      date: originDay,
    });
    const meridaTrip = findTrip(fromMerida.body, openTripId);
    const cancunTrip = findTrip(fromCancun.body, cancunTripId);

    expect(fromMerida.status).toBe(200);
    expect(fromCancun.status).toBe(200);
    expect(meridaTrip.originTimezone).toBe(MERIDA_ZONE);
    expect(meridaTrip.departureAt).toBe(
      `${originDay}T23:30:00${MERIDA_OFFSET}`,
    );
    expect(cancunTrip.originTimezone).toBe(CANCUN_ZONE);
    expect(cancunTrip.departureAt).toBe(
      `${originDay}T09:15:00${CANCUN_OFFSET}`,
    );
  });
});

interface TripSummaryBody {
  id: string;
  origin: string;
  destination: string;
  originTimezone: string;
  departureAt: string;
  soldOut: boolean;
  ticketTypes: Array<{
    id: string;
    name: string;
    priceCents: number;
    available: number;
  }>;
}

function search(
  app: INestApplication,
  query: { origin: string; destination: string; date: string },
) {
  return request(app.getHttpServer()).get('/api/trips').query(query);
}

function findTrip(body: unknown, id: string): TripSummaryBody {
  if (!Array.isArray(body)) {
    throw new Error('expected an array');
  }
  const trip = (body as TripSummaryBody[]).find((item) => item.id === id);
  if (!trip) {
    throw new Error(`missing trip ${id}`);
  }
  return trip;
}

function ticketTypeNamed<T extends { name: string }>(
  ticketTypes: T[],
  name: string,
): T {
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

function createTrip(input: {
  originId: string;
  destinationId: string;
  departureAt: Date;
  ticketTypes: Array<{
    name: string;
    priceCents: number;
    capacity: number;
    available: number;
  }>;
}) {
  return prisma.trip.create({
    data: {
      originId: input.originId,
      destinationId: input.destinationId,
      departureAt: input.departureAt,
      ticketTypes: { create: input.ticketTypes },
    },
    include: { ticketTypes: true },
  });
}
