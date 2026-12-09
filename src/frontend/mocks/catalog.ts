/**
 * Simulated trip catalog for the prototype.
 * Mirrors the seed in the plan (§3.1). Not real inventory.
 */
import type { Purchase } from '../lib/types';
import { formatDeparture, zonedWallTime } from './time';

const GENERAL_PRICE_CENTS = 65_000;
const PREFERENTE_PRICE_CENTS = 95_000;
const MAX_TICKETS_PER_PURCHASE = 10;
const HOUR_MS = 60 * 60 * 1000;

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

export type TripFixture = {
  key: string;
  id: string;
  origin: string;
  destination: string;
  originTimezone: string;
  departure: Date;
  maxTicketsPerPurchase: number;
  ticketTypes: Array<Seat & { id: string }>;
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

const ROUTES: Array<{
  origin: string;
  destination: string;
  seats: Seat[];
}> = [
  { origin: 'Mérida', destination: 'Cancún', seats: STANDARD_SEATS },
  { origin: 'Cancún', destination: 'Mérida', seats: STANDARD_SEATS },
  { origin: 'Mérida', destination: 'Campeche', seats: STANDARD_SEATS },
  { origin: 'Campeche', destination: 'Mérida', seats: GENERAL_ONLY_SEATS },
  { origin: 'Campeche', destination: 'Cancún', seats: STANDARD_SEATS },
];

let sequence = 0;

function nextId(): string {
  sequence += 1;
  return `00000000-0000-4000-8000-${sequence.toString(16).padStart(12, '0')}`;
}

function timezoneOf(name: string): string {
  const location = LOCATIONS.find((item) => item.name === name);
  if (!location) {
    throw new Error(`Unknown location: ${name}`);
  }
  return location.timezone;
}

function makeTrip(input: {
  key: string;
  origin: string;
  destination: string;
  departure: Date;
  seats: Seat[];
}): TripFixture {
  return {
    key: input.key,
    id: nextId(),
    origin: input.origin,
    destination: input.destination,
    originTimezone: timezoneOf(input.origin),
    departure: input.departure,
    maxTicketsPerPurchase: MAX_TICKETS_PER_PURCHASE,
    ticketTypes: input.seats.map((seat) => ({ ...seat, id: nextId() })),
  };
}

function createTrips(now: Date): TripFixture[] {
  const trips: TripFixture[] = [];
  for (let day = 1; day <= 7; day += 1) {
    for (const route of ROUTES) {
      const timeZone = timezoneOf(route.origin);
      trips.push(
        makeTrip({
          key: `${route.origin}|${route.destination}|d${day}|0830`,
          origin: route.origin,
          destination: route.destination,
          departure: zonedWallTime(now, timeZone, day, 8, 30),
          seats: route.seats,
        }),
      );
    }
    trips.push(
      makeTrip({
        key: `Mérida|Cancún|d${day}|1400`,
        origin: 'Mérida',
        destination: 'Cancún',
        departure: zonedWallTime(now, 'America/Merida', day, 14, 0),
        seats: STANDARD_SEATS,
      }),
    );
  }

  trips.push(
    makeTrip({
      key: 'midnight',
      origin: 'Mérida',
      destination: 'Cancún',
      departure: zonedWallTime(now, 'America/Merida', 1, 23, 30),
      seats: STANDARD_SEATS,
    }),
    makeTrip({
      key: 'low-capacity',
      origin: 'Mérida',
      destination: 'Cancún',
      departure: zonedWallTime(now, 'America/Merida', 1, 11, 0),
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
    }),
    makeTrip({
      key: 'sold-out',
      origin: 'Mérida',
      destination: 'Cancún',
      departure: zonedWallTime(now, 'America/Merida', 1, 16, 0),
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
    }),
    makeTrip({
      key: 'departing-soon',
      origin: 'Mérida',
      destination: 'Campeche',
      departure: new Date(now.getTime() + 2 * HOUR_MS),
      seats: STANDARD_SEATS,
    }),
    makeTrip({
      key: 'departed',
      origin: 'Mérida',
      destination: 'Campeche',
      departure: new Date(now.getTime() - 2 * HOUR_MS),
      seats: STANDARD_SEATS,
    }),
  );

  return trips;
}

export const trips = createTrips(new Date());

export function presentTrip(trip: TripFixture): Purchase['trip'] {
  return {
    id: trip.id,
    origin: trip.origin,
    destination: trip.destination,
    originTimezone: trip.originTimezone,
    departureAt: formatDeparture(trip.departure, trip.originTimezone),
  };
}

export function findTrip(key: string): TripFixture {
  const trip = trips.find((item) => item.key === key);
  if (!trip) {
    throw new Error(`Missing fixture trip: ${key}`);
  }
  return trip;
}
