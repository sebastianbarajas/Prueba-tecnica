import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createTestApp } from '../create-test-app';

const prisma = new PrismaClient();
const HOUR_MS = 60 * 60 * 1000;

describe('orígenes y destinos', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const now = Date.now();
    const future = new Date(now + 2 * HOUR_MS);
    const past = new Date(now - 2 * HOUR_MS);

    const merida = await prisma.location.create({
      data: { name: 'Mérida', timezone: 'America/Merida' },
    });
    const campeche = await prisma.location.create({
      data: { name: 'Campeche', timezone: 'America/Merida' },
    });
    const cancun = await prisma.location.create({
      data: { name: 'Cancún', timezone: 'America/Cancun' },
    });
    await prisma.location.create({
      data: { name: 'Progreso', timezone: 'America/Merida' },
    });

    await createTrip({
      originId: merida.id,
      destinationId: campeche.id,
      departureAt: future,
      capacity: 2,
      available: 0,
    });
    await createTrip({
      originId: merida.id,
      destinationId: cancun.id,
      departureAt: past,
      capacity: 30,
      available: 30,
    });
    await createTrip({
      originId: campeche.id,
      destinationId: cancun.id,
      departureAt: past,
      capacity: 30,
      available: 10,
    });
    await createTrip({
      originId: cancun.id,
      destinationId: merida.id,
      departureAt: new Date(now + 3 * HOUR_MS),
      capacity: 30,
      available: 12,
    });

    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('RF-47: solo orígenes con viajes futuros, incluidos agotados', async () => {
    const response = await request(app.getHttpServer()).get('/api/origins');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);
    expect(response.body).toEqual(
      expect.arrayContaining([
        { name: 'Mérida', timezone: 'America/Merida' },
        { name: 'Cancún', timezone: 'America/Cancun' },
      ]),
    );
  });

  it('RF-48: destinos del origen', async () => {
    const merida = await request(app.getHttpServer())
      .get('/api/destinations')
      .query({ origin: 'Mérida' });
    const cancun = await request(app.getHttpServer())
      .get('/api/destinations')
      .query({ origin: 'Cancún' });
    const campeche = await request(app.getHttpServer())
      .get('/api/destinations')
      .query({ origin: 'Campeche' });

    expect(merida.status).toBe(200);
    expect(merida.body).toEqual([{ name: 'Campeche' }]);
    expect(cancun.status).toBe(200);
    expect(cancun.body).toEqual([{ name: 'Mérida' }]);
    expect(campeche.status).toBe(200);
    expect(campeche.body).toEqual([]);
  });

  it('origen inexistente → lista vacía', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/destinations')
      .query({ origin: 'Marte' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('falta origin → 400', async () => {
    const missing = await request(app.getHttpServer()).get('/api/destinations');
    const empty = await request(app.getHttpServer())
      .get('/api/destinations')
      .query({ origin: '' });

    const validationError = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos son inválidos.',
        details: [{ field: 'origin', message: 'no debe estar vacío' }],
      },
    };

    expect(missing.status).toBe(400);
    expect(missing.body).toEqual(validationError);
    expect(empty.status).toBe(400);
    expect(empty.body).toEqual(validationError);
  });
});

function createTrip(input: {
  originId: string;
  destinationId: string;
  departureAt: Date;
  capacity: number;
  available: number;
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
          capacity: input.capacity,
          available: input.available,
        },
      },
    },
  });
}
