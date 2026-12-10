/**
 * HTTP client for the public API. Pages import this module only.
 * One idempotency key stays with the open purchase attempt and is replaced
 * after that attempt ends as CONFIRMED or REJECTED.
 */
import { ApiError } from './api-error';
import type {
  DestinationOption,
  OriginOption,
  Purchase,
  PurchaseRequest,
  TripDetail,
  TripSummary,
} from './types';

type JsonInit = {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
};

let openAttemptKey: string | null = null;

function attemptKey(): string {
  if (openAttemptKey === null) {
    openAttemptKey = crypto.randomUUID();
  }
  return openAttemptKey;
}

function closeAttempt(key: string): void {
  if (openAttemptKey === key) {
    openAttemptKey = null;
  }
}

function errorFromBody(status: number, body: unknown): ApiError {
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return new ApiError(status, 'INTERNAL_ERROR');
  }
  const error = body.error;
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return new ApiError(status, 'INTERNAL_ERROR');
  }
  const { code } = error;
  if (typeof code !== 'string' || code === '') {
    return new ApiError(status, 'INTERNAL_ERROR');
  }
  if ('details' in error) {
    return new ApiError(status, code, error.details);
  }
  return new ApiError(status, code);
}

async function readBody(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    if (text.trim() === '') {
      return null;
    }
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function requestJson<T>(path: string, init?: JsonInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init?.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...init?.headers,
      },
      body: init?.body,
    });
  } catch {
    throw new ApiError(0, 'INTERNAL_ERROR');
  }
  const body = await readBody(response);
  if (!response.ok) {
    throw errorFromBody(response.status, body);
  }
  if (body === null) {
    throw new ApiError(response.status, 'INTERNAL_ERROR');
  }
  return body as T;
}

export function getOrigins(): Promise<OriginOption[]> {
  return requestJson('/api/origins');
}

export function getDestinations(origin: string): Promise<DestinationOption[]> {
  const params = new URLSearchParams({ origin });
  return requestJson(`/api/destinations?${params.toString()}`);
}

export function searchTrips(query: {
  origin: string;
  destination: string;
  date: string;
}): Promise<TripSummary[]> {
  const params = new URLSearchParams({
    origin: query.origin,
    destination: query.destination,
    date: query.date,
  });
  return requestJson(`/api/trips?${params.toString()}`);
}

export function getTrip(tripId: string): Promise<TripDetail> {
  return requestJson(`/api/trips/${encodeURIComponent(tripId)}`);
}

export async function createWebPurchase(
  request: PurchaseRequest,
): Promise<Purchase> {
  const key = attemptKey();
  const purchase = await requestJson<Purchase>('/api/web/purchases', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(request),
  });
  if (purchase.status === 'CONFIRMED' || purchase.status === 'REJECTED') {
    closeAttempt(key);
  }
  return purchase;
}

export function getPurchase(folio: string): Promise<Purchase> {
  return requestJson(`/api/purchases/${encodeURIComponent(folio)}`);
}
