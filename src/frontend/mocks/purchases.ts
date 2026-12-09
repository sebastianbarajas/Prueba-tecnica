/**
 * Simulated purchases for the prototype. Not real sales.
 * The sold-out trip's confirmed purchases cover its capacity.
 */
import type { Purchase, PurchaseRequest } from '../lib/types';
import { findTrip, presentTrip, type TripFixture } from './catalog';

type PurchaseLine = {
  ticketTypeId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  passengerNames: string[];
};

let ticketSequence = 0;

function nextTicketId(): string {
  ticketSequence += 1;
  return `20000000-0000-4000-8000-${ticketSequence.toString(16).padStart(12, '0')}`;
}

export function displayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleUpperCase('es-MX');
}

export function maskEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const at = normalized.indexOf('@');
  if (at <= 0) {
    return normalized;
  }
  return `${normalized[0]}***${normalized.slice(at)}`;
}

function passengers(quantity: number, label: string): string[] {
  return Array.from(
    { length: quantity },
    (_, index) => `${label} ${index + 1}`,
  );
}

function buildPurchase(input: {
  folio: string;
  trip: TripFixture;
  contactName: string;
  contactEmail: string;
  lines: PurchaseLine[];
  status: Purchase['status'];
}): Purchase {
  const purchase: Purchase = {
    folio: input.folio,
    status: input.status,
    channel: 'WEB',
    trip: presentTrip(input.trip),
    contact: {
      name: displayName(input.contactName),
      email: maskEmail(input.contactEmail),
    },
    items: input.lines.map((line) => ({
      ticketTypeId: line.ticketTypeId,
      name: line.name,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    })),
    totalCents: input.lines.reduce(
      (sum, line) => sum + line.unitPriceCents * line.quantity,
      0,
    ),
    createdAt: new Date().toISOString(),
  };
  if (input.status === 'CONFIRMED') {
    purchase.tickets = input.lines.flatMap((line) =>
      line.passengerNames.map((passengerName) => ({
        id: nextTicketId(),
        ticketType: line.name,
        passengerName: displayName(passengerName),
      })),
    );
  }
  return purchase;
}

export function confirmedPurchase(input: {
  folio: string;
  trip: TripFixture;
  contactName: string;
  contactEmail: string;
  lines: PurchaseLine[];
}): Purchase {
  return buildPurchase({ ...input, status: 'CONFIRMED' });
}

export function rejectedPurchaseFromRequest(
  trip: TripFixture,
  request: PurchaseRequest,
  folio: string,
  lines: PurchaseLine[],
): Purchase {
  return buildPurchase({
    folio,
    trip,
    contactName: request.contact.name,
    contactEmail: request.contact.email,
    lines,
    status: 'REJECTED',
  });
}

function seat(
  trip: TripFixture,
  name: 'General' | 'Preferente',
): TripFixture['ticketTypes'][number] {
  const ticketType = trip.ticketTypes.find((type) => type.name === name);
  if (!ticketType) {
    throw new Error(`Missing ticket type ${name} on ${trip.key}`);
  }
  return ticketType;
}

function soldOutPurchases(trip: TripFixture): Purchase[] {
  const general = seat(trip, 'General');
  const preferente = seat(trip, 'Preferente');
  const batches: Array<{
    folio: string;
    type: TripFixture['ticketTypes'][number];
    quantity: number;
  }> = [
    { folio: 'K7XM4QPA', type: general, quantity: 2 },
    { folio: 'C2NP4QR3', type: general, quantity: 10 },
    { folio: 'D3NP4QR4', type: general, quantity: 10 },
    { folio: 'E4NP4QR5', type: general, quantity: 8 },
    { folio: 'F5NP4QR6', type: preferente, quantity: 10 },
  ];
  return batches.map((batch) =>
    confirmedPurchase({
      folio: batch.folio,
      trip,
      contactName: 'Pasajero de ejemplo',
      contactEmail: 'pasajero@example.com',
      lines: [
        {
          ticketTypeId: batch.type.id,
          name: batch.type.name,
          quantity: batch.quantity,
          unitPriceCents: batch.type.priceCents,
          passengerNames: passengers(batch.quantity, batch.type.name),
        },
      ],
    }),
  );
}

function rejectedPurchase(trip: TripFixture): Purchase {
  const general = seat(trip, 'General');
  return {
    folio: 'B7NP4QRS',
    status: 'REJECTED',
    channel: 'WEB',
    trip: presentTrip(trip),
    contact: {
      name: displayName('Luis Pérez'),
      email: maskEmail('luis@example.com'),
    },
    items: [
      {
        ticketTypeId: general.id,
        name: general.name,
        quantity: 1,
        unitPriceCents: general.priceCents,
      },
    ],
    totalCents: general.priceCents,
    createdAt: new Date().toISOString(),
  };
}

export function purchaseFromRequest(
  trip: TripFixture,
  request: PurchaseRequest,
  folio: string,
  lines: PurchaseLine[],
): Purchase {
  return confirmedPurchase({
    folio,
    trip,
    contactName: request.contact.name,
    contactEmail: request.contact.email,
    lines,
  });
}

export const initialPurchases: Purchase[] = [
  ...soldOutPurchases(findTrip('sold-out')),
  rejectedPurchase(findTrip('Mérida|Cancún|d1|0830')),
];
