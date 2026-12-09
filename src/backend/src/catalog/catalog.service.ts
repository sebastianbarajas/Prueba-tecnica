import { Injectable } from '@nestjs/common';
import { DomainError } from '../common/domain-error';
import { PrismaService } from '../prisma/prisma.service';

const TRIP_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OriginOption {
  name: string;
  timezone: string;
}

export interface DestinationOption {
  name: string;
}

export interface TicketTypeSummary {
  id: string;
  name: string;
  priceCents: number;
  available: number;
}

export interface TripSummary {
  id: string;
  origin: string;
  destination: string;
  originTimezone: string;
  departureAt: string;
  soldOut: boolean;
  ticketTypes: TicketTypeSummary[];
}

export interface TripDetail extends TripSummary {
  maxTicketsPerPurchase: number;
}

interface TripRow {
  id: string;
  origin: string;
  destination: string;
  originTimezone: string;
  departureAt: Date;
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  listOrigins(): Promise<OriginOption[]> {
    return this.prisma.location.findMany({
      where: {
        originTrips: {
          some: { departureAt: { gt: new Date() } },
        },
      },
      select: { name: true, timezone: true },
      orderBy: { name: 'asc' },
    });
  }

  listDestinations(origin: string): Promise<DestinationOption[]> {
    return this.prisma.location.findMany({
      where: {
        destinationTrips: {
          some: {
            departureAt: { gt: new Date() },
            origin: { name: origin },
          },
        },
      },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
  }

  async searchTrips(
    origin: string,
    destination: string,
    date: string,
  ): Promise<TripSummary[]> {
    const trips = await this.prisma.$queryRaw<TripRow[]>`
      SELECT
        t.id::text AS id,
        origin.name AS origin,
        destination.name AS destination,
        origin.timezone AS "originTimezone",
        t."departureAt" AS "departureAt"
      FROM "Trip" t
      INNER JOIN "Location" origin ON origin.id = t."originId"
      INNER JOIN "Location" destination ON destination.id = t."destinationId"
      WHERE origin.name = ${origin}
        AND destination.name = ${destination}
        AND t."departureAt" >= (
          CAST(${date} AS timestamp) AT TIME ZONE origin.timezone
        )
        AND t."departureAt" < (
          ((CAST(${date} AS date) + 1)::timestamp) AT TIME ZONE origin.timezone
        )
        AND t."departureAt" > NOW()
      ORDER BY t."departureAt" ASC
    `;

    if (trips.length === 0) {
      return [];
    }

    const ticketTypes = await this.prisma.ticketType.findMany({
      where: { tripId: { in: trips.map((trip) => trip.id) } },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        tripId: true,
        name: true,
        priceCents: true,
        available: true,
      },
    });
    const ticketTypesByTrip = new Map<string, TicketTypeSummary[]>();
    for (const ticketType of ticketTypes) {
      const summaries = ticketTypesByTrip.get(ticketType.tripId) ?? [];
      summaries.push({
        id: ticketType.id,
        name: ticketType.name,
        priceCents: ticketType.priceCents,
        available: ticketType.available,
      });
      ticketTypesByTrip.set(ticketType.tripId, summaries);
    }

    return trips.map((trip) => {
      const summaries = ticketTypesByTrip.get(trip.id) ?? [];
      return {
        id: trip.id,
        origin: trip.origin,
        destination: trip.destination,
        originTimezone: trip.originTimezone,
        departureAt: formatDepartureAt(trip.departureAt, trip.originTimezone),
        soldOut: summaries.every((ticketType) => ticketType.available <= 0),
        ticketTypes: summaries,
      };
    });
  }

  async getTrip(tripId: string): Promise<TripDetail> {
    if (!TRIP_ID_PATTERN.test(tripId)) {
      throw new DomainError('TRIP_NOT_FOUND');
    }

    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        id: true,
        departureAt: true,
        maxTicketsPerPurchase: true,
        origin: { select: { name: true, timezone: true } },
        destination: { select: { name: true } },
        ticketTypes: {
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            priceCents: true,
            available: true,
          },
        },
      },
    });

    if (!trip) {
      throw new DomainError('TRIP_NOT_FOUND');
    }

    const ticketTypes = trip.ticketTypes.map((ticketType) => ({
      id: ticketType.id,
      name: ticketType.name,
      priceCents: ticketType.priceCents,
      available: ticketType.available,
    }));

    return {
      id: trip.id,
      origin: trip.origin.name,
      destination: trip.destination.name,
      originTimezone: trip.origin.timezone,
      departureAt: formatDepartureAt(trip.departureAt, trip.origin.timezone),
      soldOut: ticketTypes.every((ticketType) => ticketType.available <= 0),
      maxTicketsPerPurchase: trip.maxTicketsPerPurchase,
      ticketTypes,
    };
  }
}

export function formatDepartureAt(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new Error(`Missing date part: ${type}`);
    }
    return value;
  };
  const offset = read('timeZoneName').replace(/^GMT/, '');
  return `${read('year')}-${read('month')}-${read('day')}T${read('hour')}:${read('minute')}:${read('second')}${offset}`;
}
