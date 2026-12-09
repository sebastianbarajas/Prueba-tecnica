import { createHash } from 'node:crypto';

import { normalizeEmail } from './normalize-email';
import { normalizeName } from './normalize-name';

export interface PurchaseHashItem {
  ticketTypeId: string;
  quantity: number;
  passengerNames: readonly string[];
}

export interface PurchaseHashInput {
  tripId: string;
  contactName: string;
  contactEmail: string;
  items: readonly PurchaseHashItem[];
  paymentToken: string;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function compareTicketTypeId(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

/**
 * SHA-256 hex of the canonical purchase request. Zero-quantity items are
 * dropped, the rest are sorted by ticket type id, and passenger order is
 * kept. Names and email are normalized. The payment token is included only
 * as its own SHA-256 hex.
 */
export function hashPurchaseRequest(input: PurchaseHashInput): string {
  const items = input.items
    .filter((item) => item.quantity !== 0)
    .map((item) => ({
      ticketTypeId: item.ticketTypeId,
      quantity: item.quantity,
      passengerNames: item.passengerNames.map((name) => normalizeName(name)),
    }))
    .sort((left, right) =>
      compareTicketTypeId(left.ticketTypeId, right.ticketTypeId),
    );

  const canonical = {
    tripId: input.tripId,
    contact: {
      name: normalizeName(input.contactName),
      email: normalizeEmail(input.contactEmail),
    },
    items,
    paymentTokenHash: sha256Hex(input.paymentToken),
  };

  return sha256Hex(JSON.stringify(canonical));
}
