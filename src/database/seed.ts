/**
 * Development seed. Departure times are relative to the load instant.
 * The catalog follows the plan (§3.1). It loads only when the business
 * tables are empty.
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';

const GENERAL_PRICE_CENTS = 65_000;
const PREFERENTE_PRICE_CENTS = 95_000;
const HOUR_MS = 60 * 60 * 1000;

const OFFSET_BY_ZONE: Record<string, string> = {
  'America/Merida': '-06:00',
  'America/Cancun': '-05:00',
};

const LOCATIONS = [
  { name: 'Mérida', timezone: 'America/Merida' },
  { name: 'Campeche', timezone: 'America/Merida' },
  { name: 'Cancún', timezone: 'America/Cancun' },
] as const;

type Seat = {
  name: 'General' | 'Preferente';
  priceCents: number;
  capacity: number;
  available: number;
};

type TripSeed = {
  origin: string;
  destination: string;
  departureAt: Date;
  seats: Seat[];
  soldOut?: boolean;
};

const STANDARD_SEATS: Seat[] = [
  {
    name: 'General',
    priceCents: GENERAL_PRICE_CENTS,
    capacity: 30,
    available: 30,
  },
  {
    name: 'Preferente',
    priceCents: PREFERENTE_PRICE_CENTS,
    capacity: 10,
    available: 10,
  },
];

const GENERAL_ONLY_SEATS: Seat[] = [
  {
    name: 'General',
    priceCents: GENERAL_PRICE_CENTS,
    capacity: 30,
    available: 30,
  },
];

const ROUTES: Array<{ origin: string; destination: string; seats: Seat[] }> = [
  { origin: 'Mérida', destination: 'Cancún', seats: STANDARD_SEATS },
  { origin: 'Cancún', destination: 'Mérida', seats: STANDARD_SEATS },
  { origin: 'Mérida', destination: 'Campeche', seats: STANDARD_SEATS },
  { origin: 'Campeche', destination: 'Mérida', seats: GENERAL_ONLY_SEATS },
  { origin: 'Campeche', destination: 'Cancún', seats: STANDARD_SEATS },
];

const SOLD_OUT_PURCHASES = [
  { folio: 'K7XM4QPA', ticketTypeName: 'General', quantity: 2 },
  { folio: 'C2NP4QR3', ticketTypeName: 'General', quantity: 10 },
  { folio: 'D3NP4QR4', ticketTypeName: 'General', quantity: 10 },
  { folio: 'E4NP4QR5', ticketTypeName: 'General', quantity: 8 },
  { folio: 'F5NP4QR6', ticketTypeName: 'Preferente', quantity: 10 },
] as const;

const SOLD_OUT_CONTACT = {
  name: 'PASAJERO DE EJEMPLO',
  email: 'pasajero@example.com',
} as const;

function zoneOffset(timeZone: string): string {
  const offset = OFFSET_BY_ZONE[timeZone];
  if (!offset) {
    throw new Error(`Unknown timezone: ${timeZone}`);
  }
  return offset;
}

function timezoneOf(name: string): string {
  const location = LOCATIONS.find((item) => item.name === name);
  if (!location) {
    throw new Error(`Unknown location: ${name}`);
  }
  return location.timezone;
}

function zonedWallTime(
  now: Date,
  timeZone: string,
  dayOffset: number,
  hour: number,
  minute: number,
): Date {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [yearText, monthText, dayText] = today.split('-');
  const shifted = new Date(
    Date.UTC(
      Number(yearText),
      Number(monthText) - 1,
      Number(dayText) + dayOffset,
    ),
  );
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const hourText = String(hour).padStart(2, '0');
  const minuteText = String(minute).padStart(2, '0');
  return new Date(
    `${year}-${month}-${day}T${hourText}:${minuteText}:00${zoneOffset(timeZone)}`,
  );
}

function buildTrips(now: Date): TripSeed[] {
  const trips: TripSeed[] = [];
  for (let day = 1; day <= 7; day += 1) {
    for (const route of ROUTES) {
      trips.push({
        origin: route.origin,
        destination: route.destination,
        departureAt: zonedWallTime(now, timezoneOf(route.origin), day, 8, 30),
        seats: route.seats,
      });
    }
    trips.push({
      origin: 'Mérida',
      destination: 'Cancún',
      departureAt: zonedWallTime(now, 'America/Merida', day, 14, 0),
      seats: STANDARD_SEATS,
    });
  }

  trips.push(
    {
      origin: 'Mérida',
      destination: 'Cancún',
      departureAt: zonedWallTime(now, 'America/Merida', 1, 23, 30),
      seats: STANDARD_SEATS,
    },
    {
      origin: 'Mérida',
      destination: 'Cancún',
      departureAt: zonedWallTime(now, 'America/Merida', 1, 11, 0),
      seats: [
        {
          name: 'General',
          priceCents: GENERAL_PRICE_CENTS,
          capacity: 2,
          available: 2,
        },
        {
          name: 'Preferente',
          priceCents: PREFERENTE_PRICE_CENTS,
          capacity: 1,
          available: 1,
        },
      ],
    },
    {
      origin: 'Mérida',
      destination: 'Cancún',
      departureAt: zonedWallTime(now, 'America/Merida', 1, 16, 0),
      seats: [
        {
          name: 'General',
          priceCents: GENERAL_PRICE_CENTS,
          capacity: 30,
          available: 0,
        },
        {
          name: 'Preferente',
          priceCents: PREFERENTE_PRICE_CENTS,
          capacity: 10,
          available: 0,
        },
      ],
      soldOut: true,
    },
    {
      origin: 'Mérida',
      destination: 'Campeche',
      departureAt: new Date(now.getTime() + 2 * HOUR_MS),
      seats: STANDARD_SEATS,
    },
    {
      origin: 'Mérida',
      destination: 'Campeche',
      departureAt: new Date(now.getTime() - 2 * HOUR_MS),
      seats: STANDARD_SEATS,
    },
  );

  return trips;
}

function passengerNames(label: string, quantity: number): string[] {
  return Array.from({ length: quantity }, (_, index) =>
    `${label} ${index + 1}`.toLocaleUpperCase('es-MX'),
  );
}

async function isBusinessDatabaseEmpty(
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const counts = [
    await tx.location.count(),
    await tx.trip.count(),
    await tx.ticketType.count(),
    await tx.purchase.count(),
    await tx.purchaseItem.count(),
    await tx.ticket.count(),
  ];
  return counts.every((count) => count === 0);
}

export async function seedIfEmpty(
  prisma: PrismaClient,
): Promise<'seeded' | 'skipped'> {
  const now = new Date();
  return prisma.$transaction(
    async (tx) => {
      if (!(await isBusinessDatabaseEmpty(tx))) {
        return 'skipped';
      }

      const locationIds = new Map<string, string>();
      for (const location of LOCATIONS) {
        const created = await tx.location.create({ data: { ...location } });
        locationIds.set(created.name, created.id);
      }

      let soldOut: {
        id: string;
        ticketTypes: Array<{ id: string; name: string; priceCents: number }>;
      } | null = null;
      for (const trip of buildTrips(now)) {
        const originId = locationIds.get(trip.origin);
        const destinationId = locationIds.get(trip.destination);
        if (!originId || !destinationId) {
          throw new Error(
            `Unknown route ${trip.origin} -> ${trip.destination}`,
          );
        }
        const created = await tx.trip.create({
          data: {
            originId,
            destinationId,
            departureAt: trip.departureAt,
            ticketTypes: { create: trip.seats.map((seat) => ({ ...seat })) },
          },
          include: { ticketTypes: true },
        });
        if (trip.soldOut) {
          soldOut = created;
        }
      }

      if (!soldOut) {
        throw new Error('Sold-out trip was not created');
      }

      for (const batch of SOLD_OUT_PURCHASES) {
        const ticketType = soldOut.ticketTypes.find(
          (type) => type.name === batch.ticketTypeName,
        );
        if (!ticketType) {
          throw new Error(
            `Missing sold-out ticket type ${batch.ticketTypeName}`,
          );
        }
        await tx.purchase.create({
          data: {
            folio: batch.folio,
            tripId: soldOut.id,
            channel: 'WEB',
            status: 'CONFIRMED',
            idempotencyKey: `seed-${batch.folio}`,
            // Fixture marker. The purchase hash is a later task.
            requestHash: `seed:${batch.folio}`,
            contactName: SOLD_OUT_CONTACT.name,
            contactEmail: SOLD_OUT_CONTACT.email,
            totalCents: ticketType.priceCents * batch.quantity,
            items: {
              create: {
                ticketTypeId: ticketType.id,
                quantity: batch.quantity,
                unitPriceCents: ticketType.priceCents,
              },
            },
            tickets: {
              create: passengerNames(ticketType.name, batch.quantity).map(
                (passengerName) => ({
                  ticketTypeId: ticketType.id,
                  passengerName,
                }),
              ),
            },
          },
        });
      }

      return 'seeded';
    },
    { maxWait: 5_000, timeout: 15_000 },
  );
}

function loadDotEnv(filePath: string): void {
  const contents = readFileSync(filePath, 'utf8');
  for (const line of contents.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function findDotEnv(): string | undefined {
  let directory = process.cwd();
  for (let depth = 0; depth < 4; depth += 1) {
    const candidate = resolve(directory, '.env');
    if (existsSync(candidate)) {
      return candidate;
    }
    const parent = resolve(directory, '..');
    if (parent === directory) {
      return undefined;
    }
    directory = parent;
  }
  return undefined;
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  const fileName = basename(entry);
  return fileName === 'seed.ts' || fileName === 'seed.js';
}

if (isExecutedDirectly()) {
  const envFile = findDotEnv();
  if (envFile) {
    loadDotEnv(envFile);
  }
  const prisma = new PrismaClient();
  seedIfEmpty(prisma)
    .then((result) => {
      if (result === 'seeded') {
        console.log('Seed cargado.');
      } else {
        console.log('La base ya tiene datos; no se volvió a cargar el seed.');
      }
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => {
      void prisma.$disconnect();
    });
}
