/**
 * Prototype data access. UI imports this module only, never the mocks.
 * The HTTP client replaces these functions later; the signatures stay.
 */
import { ApiError } from './api-error';
import {
  initialPurchases,
  purchaseFromRequest,
  rejectedPurchaseFromRequest,
} from '../mocks/purchases';
import { trips, type TripFixture } from '../mocks/catalog';
import { formatDeparture } from '../mocks/time';
import type {
  DestinationOption,
  OriginOption,
  Purchase,
  PurchaseRequest,
  TripDetail,
  TripSummary,
} from './types';

const FOLIO_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

type StoredTrip = TripDetail & { departureMs: number; fixture: TripFixture };

function toStored(trip: TripFixture): StoredTrip {
  const ticketTypes = trip.ticketTypes.map((type) => ({
    id: type.id,
    name: type.name,
    priceCents: type.priceCents,
    available: type.available,
  }));
  return {
    id: trip.id,
    origin: trip.origin,
    destination: trip.destination,
    originTimezone: trip.originTimezone,
    departureAt: formatDeparture(trip.departure, trip.originTimezone),
    soldOut: ticketTypes.every((type) => type.available <= 0),
    maxTicketsPerPurchase: trip.maxTicketsPerPurchase,
    ticketTypes,
    departureMs: trip.departure.getTime(),
    fixture: trip,
  };
}

const storedTrips = trips.map(toStored);
const purchases: Purchase[] = [...initialPurchases];

export const SIMULATED_PURCHASE_RESULTS = [
  'confirmed',
  'rejected',
  'insufficient_capacity',
  'departed',
  'invalid',
] as const;

export type SimulatedPurchaseResult =
  (typeof SIMULATED_PURCHASE_RESULTS)[number];

/**
 * Prototype-only switch so the purchase screen can show each result.
 * It is not a payment or capacity rule. The HTTP client will not keep it.
 */
let simulatedPurchaseResult: SimulatedPurchaseResult = 'confirmed';

export function isSimulatedPurchaseResult(
  value: string,
): value is SimulatedPurchaseResult {
  return (SIMULATED_PURCHASE_RESULTS as readonly string[]).includes(value);
}

export function setSimulatedPurchaseResult(
  result: SimulatedPurchaseResult,
): void {
  simulatedPurchaseResult = result;
}

function futureTrips(): StoredTrip[] {
  const now = Date.now();
  return storedTrips.filter((trip) => trip.departureMs > now);
}

function toSummary(trip: StoredTrip): TripSummary {
  return {
    id: trip.id,
    origin: trip.origin,
    destination: trip.destination,
    originTimezone: trip.originTimezone,
    departureAt: trip.departureAt,
    soldOut: trip.soldOut,
    ticketTypes: trip.ticketTypes,
  };
}

function toDetail(trip: StoredTrip): TripDetail {
  return {
    ...toSummary(trip),
    maxTicketsPerPurchase: trip.maxTicketsPerPurchase,
  };
}

export async function getOrigins(): Promise<OriginOption[]> {
  const byName = new Map<string, OriginOption>();
  for (const trip of futureTrips()) {
    if (!byName.has(trip.origin)) {
      byName.set(trip.origin, {
        name: trip.origin,
        timezone: trip.originTimezone,
      });
    }
  }
  return [...byName.values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'es'),
  );
}

export async function getDestinations(
  origin: string,
): Promise<DestinationOption[]> {
  const name = origin.trim();
  if (!name) {
    throw new ApiError(400, 'VALIDATION_ERROR');
  }
  const names = new Set<string>();
  for (const trip of futureTrips()) {
    if (trip.origin === name) {
      names.add(trip.destination);
    }
  }
  return [...names]
    .sort((a, b) => a.localeCompare(b, 'es'))
    .map((name) => ({ name }));
}

export async function searchTrips(query: {
  origin: string;
  destination: string;
  date: string;
}): Promise<TripSummary[]> {
  const origin = query.origin.trim();
  const destination = query.destination.trim();
  const date = query.date.trim();
  if (!origin || !destination || !CALENDAR_DATE.test(date)) {
    throw new ApiError(400, 'VALIDATION_ERROR');
  }
  return futureTrips()
    .filter(
      (trip) =>
        trip.origin === origin &&
        trip.destination === destination &&
        trip.departureAt.slice(0, 10) === date,
    )
    .map(toSummary)
    .sort((a, b) => a.departureAt.localeCompare(b.departureAt));
}

export async function getTrip(tripId: string): Promise<TripDetail> {
  const trip = storedTrips.find((item) => item.id === tripId);
  if (!trip) {
    throw new ApiError(404, 'TRIP_NOT_FOUND');
  }
  return toDetail(trip);
}

function newFolio(): string {
  const taken = new Set(purchases.map((purchase) => purchase.folio));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const folio = Array.from(
      bytes,
      (byte) => FOLIO_ALPHABET[byte % FOLIO_ALPHABET.length],
    ).join('');
    if (!taken.has(folio)) {
      return folio;
    }
  }
  throw new ApiError(500, 'INTERNAL_ERROR');
}

export async function createWebPurchase(
  request: PurchaseRequest,
): Promise<Purchase> {
  const trip = storedTrips.find((item) => item.id === request.tripId);
  if (!trip) {
    throw new ApiError(404, 'TRIP_NOT_FOUND');
  }
  if (simulatedPurchaseResult === 'invalid') {
    throw new ApiError(400, 'VALIDATION_ERROR');
  }
  if (simulatedPurchaseResult === 'departed') {
    throw new ApiError(409, 'TRIP_DEPARTED');
  }
  if (simulatedPurchaseResult === 'insufficient_capacity') {
    throw new ApiError(409, 'INSUFFICIENT_CAPACITY');
  }
  if (trip.departureMs <= Date.now()) {
    throw new ApiError(409, 'TRIP_DEPARTED');
  }
  const token = request.payment?.token ?? '';
  const contactName = request.contact?.name ?? '';
  const contactEmail = request.contact?.email ?? '';
  if (!token.trim() || !contactName.trim() || !contactEmail.trim()) {
    throw new ApiError(400, 'VALIDATION_ERROR');
  }
  if (!Array.isArray(request.items)) {
    throw new ApiError(400, 'VALIDATION_ERROR');
  }

  const lines: Array<{
    ticketTypeId: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
    passengerNames: string[];
  }> = [];
  for (const item of request.items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 0) {
      throw new ApiError(400, 'VALIDATION_ERROR');
    }
    if (item.quantity === 0) {
      continue;
    }
    const ticketType = trip.ticketTypes.find(
      (type) => type.id === item.ticketTypeId,
    );
    if (!ticketType || !Array.isArray(item.passengerNames)) {
      throw new ApiError(400, 'VALIDATION_ERROR');
    }
    if (item.passengerNames.length !== item.quantity) {
      throw new ApiError(400, 'VALIDATION_ERROR');
    }
    if (item.quantity > ticketType.available) {
      throw new ApiError(409, 'INSUFFICIENT_CAPACITY');
    }
    lines.push({
      ticketTypeId: ticketType.id,
      name: ticketType.name,
      quantity: item.quantity,
      unitPriceCents: ticketType.priceCents,
      passengerNames: item.passengerNames,
    });
  }
  if (lines.length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR');
  }

  const folio = newFolio();
  const purchase =
    simulatedPurchaseResult === 'rejected'
      ? rejectedPurchaseFromRequest(trip.fixture, request, folio, lines)
      : purchaseFromRequest(trip.fixture, request, folio, lines);
  purchases.push(purchase);
  return purchase;
}

export async function getPurchase(folio: string): Promise<Purchase> {
  const normalized = folio.trim().toUpperCase();
  const purchase = purchases.find((item) => item.folio === normalized);
  if (!purchase) {
    throw new ApiError(404, 'PURCHASE_NOT_FOUND');
  }
  return purchase;
}
