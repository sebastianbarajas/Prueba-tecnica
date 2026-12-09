import { INestApplication } from '@nestjs/common';
import { PrismaClient, TicketType } from '@prisma/client';
import request from 'supertest';
import { createTestApp } from '../create-test-app';

const prisma = new PrismaClient();
const MERIDA_ZONE = 'America/Merida';
const MERIDA_OFFSET = '-06:00';
const MISSING_TRIP_ID = '00000000-0000-4000-8000-000000000000';
const MALFORMED_TRIP_ID = 'no-es-un-uuid';

describe('detalle de viaje', () => {
  let app: INestApplication;
  let originDay: string;
  let tripId: string;
  let general: TicketType;
  let preferente: TicketType;

  beforeAll(async () => {
    originDay = addCalendarDays(localDate(new Date(), MERIDA_ZONE), 3);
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
        departureAt: new Date(`${originDay}T23:30:00${MERIDA_OFFSET}`),
        ticketTypes: {
          create: [
            {
              name: 'General',
              priceCents: 65_000,
              capacity: 30,
              available: 12,
            },
            {
              name: 'Preferente',
              priceCents: 90_000,
              capacity: 10,
              available: 4,
            },
          ],
        },
      },
      include: { ticketTypes: true },
    });

    tripId = trip.id;
    general = ticketTypeNamed(trip.ticketTypes, 'General');
    preferente = ticketTypeNamed(trip.ticketTypes, 'Preferente');
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-6: detalle con hora local y máximo', async () => {
    const response = await request(app.getHttpServer()).get(
      `/api/trips/${tripId}`,
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: tripId,
      origin: 'Mérida',
      destination: 'Cancún',
      originTimezone: MERIDA_ZONE,
      departureAt: `${originDay}T23:30:00${MERIDA_OFFSET}`,
      soldOut: false,
      maxTicketsPerPurchase: 10,
      ticketTypes: [
        {
          id: general.id,
          name: 'General',
          priceCents: 65_000,
          available: 12,
        },
        {
          id: preferente.id,
          name: 'Preferente',
          priceCents: 90_000,
          available: 4,
        },
      ],
    });
  });

  it('RF-7: id inexistente o mal formado → 404', async () => {
    const missing = await request(app.getHttpServer()).get(
      `/api/trips/${MISSING_TRIP_ID}`,
    );
    const malformed = await request(app.getHttpServer()).get(
      `/api/trips/${MALFORMED_TRIP_ID}`,
    );

    for (const response of [missing, malformed]) {
      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: {
          code: 'TRIP_NOT_FOUND',
          message: 'No se encontró el viaje.',
        },
      });
      expect(JSON.stringify(response.body)).not.toContain('stack');
    }
  });
});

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
