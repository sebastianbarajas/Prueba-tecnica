import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp } from '../create-test-app';

const prisma = new PrismaClient();
const HOUR_MS = 60 * 60 * 1000;
const ORIGIN_TIME_ZONE = 'America/Merida';
const DESTINATION_TIME_ZONE = 'America/Cancun';
const MERIDA_OFFSET = '-06:00';

describe('búsqueda de viajes', () => {
  let app: INestApplication;
  let originDay: string;
  let midnightAt: Date;
  let midnightTripId: string;
  let departedAt: Date;
  let upcomingAt: Date;
  let departedTripId: string;
  let upcomingTripId: string;

  beforeAll(async () => {
    const now = new Date();
    originDay = addCalendarDays(localDate(now, ORIGIN_TIME_ZONE), 3);
    midnightAt = new Date(`${originDay}T23:30:00${MERIDA_OFFSET}`);
    departedAt = new Date(now.getTime() - 2 * HOUR_MS);
    upcomingAt = new Date(now.getTime() + 2 * HOUR_MS);

    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: ORIGIN_TIME_ZONE },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: DESTINATION_TIME_ZONE },
    });
    const campeche = await prisma.location.create({
      data: { name: 'Campeche', timezone: ORIGIN_TIME_ZONE },
    });

    const midnightTrip = await createTrip({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: midnightAt,
    });
    const departedTrip = await createTrip({
      originId: merida.id,
      destinationId: campeche.id,
      departureAt: departedAt,
    });
    const upcomingTrip = await createTrip({
      originId: merida.id,
      destinationId: campeche.id,
      departureAt: upcomingAt,
    });

    midnightTripId = midnightTrip.id;
    departedTripId = departedTrip.id;
    upcomingTripId = upcomingTrip.id;
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-1: viaje cerca de medianoche cae en el día del origen', async () => {
    const onOriginDay = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: originDay,
    });
    const onNextDay = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: addCalendarDays(originDay, 1),
    });

    expect(onOriginDay.status).toBe(200);
    expect(tripIds(onOriginDay.body)).toEqual([midnightTripId]);
    expect(onNextDay.status).toBe(200);
    expect(tripIds(onNextDay.body)).toEqual([]);
    expect(localDate(midnightAt, ORIGIN_TIME_ZONE)).toBe(originDay);
    expect(localTime(midnightAt, ORIGIN_TIME_ZONE)).toBe('23:30');
    expect(localDate(midnightAt, DESTINATION_TIME_ZONE)).toBe(
      addCalendarDays(originDay, 1),
    );
    expect(localTime(midnightAt, DESTINATION_TIME_ZONE)).toBe('00:30');
  });

  it('RF-2: parámetro faltante o fecha inválida → 400', async () => {
    const valid = {
      origin: 'Mérida',
      destination: 'Cancún',
      date: originDay,
    };
    const missingOrigin = await search(app, {
      destination: valid.destination,
      date: valid.date,
    });
    const missingDestination = await search(app, {
      origin: valid.origin,
      date: valid.date,
    });
    const missingDate = await search(app, {
      origin: valid.origin,
      destination: valid.destination,
    });
    const emptyOrigin = await search(app, { ...valid, origin: '' });
    const emptyDestination = await search(app, { ...valid, destination: '' });
    const emptyDate = await search(app, { ...valid, date: '' });
    const impossibleDay = await search(app, { ...valid, date: '2026-02-31' });
    const notLeapDay = await search(app, { ...valid, date: '2026-02-29' });
    const notADate = await search(app, { ...valid, date: '10/12/2026' });
    const dateTime = await search(app, {
      ...valid,
      date: `${originDay}T23:30:00`,
    });
    const leapDay = await search(app, { ...valid, date: '2028-02-29' });

    expect(missingOrigin.status).toBe(400);
    expect(missingOrigin.body).toEqual(
      validationError('origin', 'no debe estar vacío'),
    );
    expect(missingDestination.status).toBe(400);
    expect(missingDestination.body).toEqual(
      validationError('destination', 'no debe estar vacío'),
    );
    expect(missingDate.status).toBe(400);
    expect(missingDate.body).toEqual(
      validationError('date', 'no debe estar vacío'),
    );
    expect(emptyOrigin.status).toBe(400);
    expect(emptyOrigin.body).toEqual(
      validationError('origin', 'no debe estar vacío'),
    );
    expect(emptyDestination.status).toBe(400);
    expect(emptyDestination.body).toEqual(
      validationError('destination', 'no debe estar vacío'),
    );
    expect(emptyDate.status).toBe(400);
    expect(emptyDate.body).toEqual(
      validationError('date', 'no debe estar vacío'),
    );
    expect(impossibleDay.status).toBe(400);
    expect(impossibleDay.body).toEqual(
      validationError('date', 'debe ser una fecha válida'),
    );
    expect(notLeapDay.status).toBe(400);
    expect(notLeapDay.body).toEqual(
      validationError('date', 'debe ser una fecha válida'),
    );
    expect(notADate.status).toBe(400);
    expect(notADate.body).toEqual(
      validationError('date', 'debe ser una fecha válida'),
    );
    expect(dateTime.status).toBe(400);
    expect(dateTime.body).toEqual(
      validationError('date', 'debe ser una fecha válida'),
    );
    expect(leapDay.status).toBe(200);
    expect(leapDay.body).toEqual([]);
  });

  it('RF-3: excluye el viaje ya salido', async () => {
    const pastDay = localDate(departedAt, ORIGIN_TIME_ZONE);
    const futureDay = localDate(upcomingAt, ORIGIN_TIME_ZONE);
    const onPastDay = await search(app, {
      origin: 'Mérida',
      destination: 'Campeche',
      date: pastDay,
    });
    const onFutureDay = await search(app, {
      origin: 'Mérida',
      destination: 'Campeche',
      date: futureDay,
    });

    expect(departedAt.getTime()).toBeLessThan(Date.now());
    expect(upcomingAt.getTime()).toBeGreaterThan(Date.now());
    expect(onPastDay.status).toBe(200);
    expect(tripIds(onPastDay.body)).toEqual(
      pastDay === futureDay ? [upcomingTripId] : [],
    );
    expect(tripIds(onPastDay.body)).not.toContain(departedTripId);
    expect(onFutureDay.status).toBe(200);
    expect(tripIds(onFutureDay.body)).toEqual([upcomingTripId]);
  });

  it('RF-49: sin coincidencias o lugar inexistente → lista vacía', async () => {
    const noTripsThatDay = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: addCalendarDays(originDay, 30),
    });
    const unknownOrigin = await search(app, {
      origin: 'Marte',
      destination: 'Cancún',
      date: originDay,
    });
    const unknownDestination = await search(app, {
      origin: 'Mérida',
      destination: 'Marte',
      date: originDay,
    });
    const pastDate = await search(app, {
      origin: 'Mérida',
      destination: 'Cancún',
      date: addCalendarDays(localDate(new Date(), ORIGIN_TIME_ZONE), -3),
    });

    expect(noTripsThatDay.status).toBe(200);
    expect(noTripsThatDay.body).toEqual([]);
    expect(unknownOrigin.status).toBe(200);
    expect(unknownOrigin.body).toEqual([]);
    expect(unknownDestination.status).toBe(200);
    expect(unknownDestination.body).toEqual([]);
    expect(pastDate.status).toBe(200);
    expect(pastDate.body).toEqual([]);
  });
});

function search(
  app: INestApplication,
  query: { origin?: string; destination?: string; date?: string },
) {
  return request(app.getHttpServer()).get('/api/trips').query(query);
}

function tripIds(body: unknown): string[] {
  expect(Array.isArray(body)).toBe(true);
  return (body as { id: string }[]).map((trip) => trip.id);
}

function validationError(field: string, message: string) {
  return {
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Los datos son inválidos.',
      details: [{ field, message }],
    },
  };
}

function localDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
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
}) {
  return prisma.trip.create({
    data: {
      originId: input.originId,
      destinationId: input.destinationId,
      departureAt: input.departureAt,
      ticketTypes: {
        create: {
          name: 'General',
          priceCents: 65_000,
          capacity: 30,
          available: 30,
        },
      },
    },
  });
}
