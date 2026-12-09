import { createHash } from 'node:crypto';

import { hashPurchaseRequest } from '../../src/purchases/request-hash';

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_TRIP_ID = '99999999-9999-4999-8999-999999999999';
const GENERAL_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PREFERENTIAL_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ZERO_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TOKEN = 'tok_demo_approve';

interface PurchaseItem {
  ticketTypeId: string;
  quantity: number;
  passengerNames: string[];
}

interface PurchaseInput {
  tripId: string;
  contactName: string;
  contactEmail: string;
  items: PurchaseItem[];
  paymentToken: string;
}

function purchase(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return {
    tripId: TRIP_ID,
    contactName: 'ANA LÓPEZ',
    contactEmail: 'ana@example.com',
    items: [
      {
        ticketTypeId: GENERAL_ID,
        quantity: 2,
        passengerNames: ['ANA LÓPEZ', 'LUIS PÉREZ'],
      },
      {
        ticketTypeId: PREFERENTIAL_ID,
        quantity: 1,
        passengerNames: ['MARÍA RUIZ'],
      },
    ],
    paymentToken: TOKEN,
    ...overrides,
  };
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

describe('huella canónica de la solicitud', () => {
  it('RF-51: el orden de los tipos y los tipos en cero no cambian la huella', () => {
    const baseline = hashPurchaseRequest(purchase());

    const reordered = hashPurchaseRequest(
      purchase({
        items: [
          {
            ticketTypeId: PREFERENTIAL_ID,
            quantity: 1,
            passengerNames: ['MARÍA RUIZ'],
          },
          {
            ticketTypeId: GENERAL_ID,
            quantity: 2,
            passengerNames: ['ANA LÓPEZ', 'LUIS PÉREZ'],
          },
        ],
      }),
    );

    const withZero = hashPurchaseRequest(
      purchase({
        items: [
          {
            ticketTypeId: ZERO_ID,
            quantity: 0,
            passengerNames: ['OTRO PASAJERO'],
          },
          {
            ticketTypeId: PREFERENTIAL_ID,
            quantity: 1,
            passengerNames: ['MARÍA RUIZ'],
          },
          {
            ticketTypeId: GENERAL_ID,
            quantity: 2,
            passengerNames: ['ANA LÓPEZ', 'LUIS PÉREZ'],
          },
        ],
      }),
    );

    const messy = hashPurchaseRequest(
      purchase({
        contactName: ' ana   lópez ',
        contactEmail: ' Ana@Example.COM ',
        items: [
          {
            ticketTypeId: GENERAL_ID,
            quantity: 2,
            passengerNames: [' ana   lópez ', 'luis   pérez'],
          },
          {
            ticketTypeId: PREFERENTIAL_ID,
            quantity: 1,
            passengerNames: ['maría ruiz'.normalize('NFD')],
          },
        ],
      }),
    );

    expect(reordered).toBe(baseline);
    expect(withZero).toBe(baseline);
    expect(messy).toBe(baseline);
  });

  it('RF-51: otro pasajero, cantidad o token sí la cambian', () => {
    const baseline = hashPurchaseRequest(purchase());

    const otherPassenger = hashPurchaseRequest(
      purchase({
        items: [
          {
            ticketTypeId: GENERAL_ID,
            quantity: 2,
            passengerNames: ['ANA LÓPEZ', 'PEDRO GÓMEZ'],
          },
          {
            ticketTypeId: PREFERENTIAL_ID,
            quantity: 1,
            passengerNames: ['MARÍA RUIZ'],
          },
        ],
      }),
    );

    const swappedPassengers = hashPurchaseRequest(
      purchase({
        items: [
          {
            ticketTypeId: GENERAL_ID,
            quantity: 2,
            passengerNames: ['LUIS PÉREZ', 'ANA LÓPEZ'],
          },
          {
            ticketTypeId: PREFERENTIAL_ID,
            quantity: 1,
            passengerNames: ['MARÍA RUIZ'],
          },
        ],
      }),
    );

    const otherQuantity = hashPurchaseRequest(
      purchase({
        items: [
          {
            ticketTypeId: GENERAL_ID,
            quantity: 3,
            passengerNames: ['ANA LÓPEZ', 'LUIS PÉREZ'],
          },
          {
            ticketTypeId: PREFERENTIAL_ID,
            quantity: 1,
            passengerNames: ['MARÍA RUIZ'],
          },
        ],
      }),
    );

    const otherToken = hashPurchaseRequest(
      purchase({ paymentToken: 'tok_other_card' }),
    );
    const otherTrip = hashPurchaseRequest(purchase({ tripId: OTHER_TRIP_ID }));
    const otherName = hashPurchaseRequest(
      purchase({ contactName: 'PEDRO GÓMEZ' }),
    );
    const otherEmail = hashPurchaseRequest(
      purchase({ contactEmail: 'pedro@example.com' }),
    );

    expect(otherPassenger).not.toBe(baseline);
    expect(swappedPassengers).not.toBe(baseline);
    expect(otherQuantity).not.toBe(baseline);
    expect(otherToken).not.toBe(baseline);
    expect(otherTrip).not.toBe(baseline);
    expect(otherName).not.toBe(baseline);
    expect(otherEmail).not.toBe(baseline);
  });

  it('RF-46: la huella no contiene el token en claro', () => {
    const token = 'tok_live_Secret-Payment-Token';
    const input = purchase({ paymentToken: token });
    const hash = hashPurchaseRequest(input);
    const canonical = JSON.stringify({
      tripId: input.tripId,
      contact: {
        name: 'ANA LÓPEZ',
        email: 'ana@example.com',
      },
      items: [
        {
          ticketTypeId: GENERAL_ID,
          quantity: 2,
          passengerNames: ['ANA LÓPEZ', 'LUIS PÉREZ'],
        },
        {
          ticketTypeId: PREFERENTIAL_ID,
          quantity: 1,
          passengerNames: ['MARÍA RUIZ'],
        },
      ],
      paymentTokenHash: sha256Hex(token),
    });

    expect(canonical.includes(token)).toBe(false);
    expect(hash).toBe(sha256Hex(canonical));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash.includes(token)).toBe(false);
  });
});
