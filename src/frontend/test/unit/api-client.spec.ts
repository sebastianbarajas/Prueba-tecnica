import { createWebPurchase } from '../../lib/api';
import type { Purchase, PurchaseRequest } from '../../lib/types';

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/;

const purchaseRequest: PurchaseRequest = {
  tripId: '11111111-1111-4111-8111-111111111111',
  contact: { name: 'Ana López', email: 'ana@gmail.com' },
  items: [
    {
      ticketTypeId: '22222222-2222-4222-8222-222222222222',
      quantity: 1,
      passengerNames: ['Ana López'],
    },
  ],
  payment: { token: 'tok_simulated' },
};

function purchase(status: Purchase['status']): Purchase {
  const body: Purchase = {
    folio: 'K7XM4QPA',
    status,
    channel: 'WEB',
    trip: {
      id: purchaseRequest.tripId,
      origin: 'Mérida',
      destination: 'Cancún',
      originTimezone: 'America/Merida',
      departureAt: '2026-12-10T08:30:00-06:00',
    },
    contact: { name: 'ANA LÓPEZ', email: 'a***@gmail.com' },
    items: [
      {
        ticketTypeId: purchaseRequest.items[0].ticketTypeId,
        name: 'General',
        quantity: 1,
        unitPriceCents: 65000,
      },
    ],
    totalCents: 65000,
    createdAt: '2026-12-10T12:00:00.000Z',
  };
  if (status === 'CONFIRMED') {
    body.tickets = [
      {
        id: '33333333-3333-4333-8333-333333333333',
        ticketType: 'General',
        passengerName: 'ANA LÓPEZ',
      },
    ];
  }
  return body;
}

function jsonResponse(body: Purchase): Response {
  const payload = JSON.stringify(body);
  return {
    ok: true,
    status: 201,
    text: () => Promise.resolve(payload),
    json: () => Promise.resolve(JSON.parse(payload) as Purchase),
  } as Response;
}

function idempotencyKeyFrom(init: RequestInit | undefined): string {
  const headers = init?.headers;
  if (headers === undefined) {
    return '';
  }
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.get('Idempotency-Key') ?? '';
  }
  if (Array.isArray(headers)) {
    const found = headers.find(
      ([name]) => name.toLowerCase() === 'idempotency-key',
    );
    return found?.[1] ?? '';
  }
  const record = headers as Record<string, string>;
  return record['Idempotency-Key'] ?? record['idempotency-key'] ?? '';
}

describe('cliente HTTP de compra', () => {
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it('RF-28: la compra envía Idempotency-Key', async () => {
    fetchMock.mockResolvedValue(jsonResponse(purchase('CONFIRMED')));
    const pending = createWebPurchase(purchaseRequest);
    pending.catch(() => undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/web/purchases');
    expect(init?.method).toBe('POST');
    expect(idempotencyKeyFrom(init)).toMatch(IDEMPOTENCY_KEY);
    await pending;
  });

  it('RF-36: envía el token de pago', async () => {
    fetchMock.mockResolvedValue(jsonResponse(purchase('CONFIRMED')));
    const pending = createWebPurchase(purchaseRequest);
    pending.catch(() => undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      String(fetchMock.mock.calls[0][1]?.body),
    ) as PurchaseRequest;
    expect(body.payment.token).toBe('tok_simulated');
    await pending;
  });

  it('RF-69: el reintento tras rechazo usa una clave nueva', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(purchase('REJECTED')))
      .mockResolvedValueOnce(jsonResponse(purchase('CONFIRMED')));
    const firstAttempt = createWebPurchase(purchaseRequest);
    firstAttempt.catch(() => undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const rejected = await firstAttempt;
    expect(rejected.status).toBe('REJECTED');
    await createWebPurchase(purchaseRequest);
    const firstKey = idempotencyKeyFrom(fetchMock.mock.calls[0][1]);
    const secondKey = idempotencyKeyFrom(fetchMock.mock.calls[1][1]);
    expect(firstKey).toMatch(IDEMPOTENCY_KEY);
    expect(secondKey).toMatch(IDEMPOTENCY_KEY);
    expect(secondKey).not.toBe(firstKey);
  });
});
