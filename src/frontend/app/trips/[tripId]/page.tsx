'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  createWebPurchase,
  getTrip,
  isSimulatedPurchaseResult,
  setSimulatedPurchaseResult,
  SIMULATED_PURCHASE_RESULTS,
  type SimulatedPurchaseResult,
} from '../../../lib/api';
import { getPaymentToken } from '../../../lib/payment-token';
import { texts, translateError } from '../../../lib/texts';
import type { Purchase, TicketType, TripDetail } from '../../../lib/types';

const PURCHASE_LOADING_MS = 800;

const fieldClassName =
  'border border-neutral-300 bg-white px-3 py-2 focus-visible:outline disabled:bg-neutral-100';

const stepClassName =
  'border border-neutral-900 px-3 py-2 focus-visible:outline disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-500';

const priceFormat = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});

function formatPrice(cents: number): string {
  return priceFormat.format(cents / 100);
}

function formatLocalDeparture(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function messageFrom(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return translateError('INTERNAL_ERROR');
}

function hasEmailShape(value: string): boolean {
  const email = value.trim();
  const at = email.indexOf('@');
  if (at <= 0 || email.includes(' ')) {
    return false;
  }
  const domain = email.slice(at + 1);
  return (
    domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.')
  );
}

function quantityCap(
  ticketTypeId: string,
  ticketTypes: TicketType[],
  quantities: Record<string, number>,
  available: number,
  maxTicketsPerPurchase: number,
): number {
  const others = ticketTypes.reduce((sum, type) => {
    if (type.id === ticketTypeId) {
      return sum;
    }
    return sum + (quantities[type.id] ?? 0);
  }, 0);
  return Math.max(0, Math.min(available, maxTicketsPerPurchase - others));
}

function tripIdFrom(params: ReturnType<typeof useParams>): string {
  const value = params.tripId;
  return typeof value === 'string' ? value : '';
}

export default function TripPurchasePage() {
  const router = useRouter();
  const tripId = tripIdFrom(useParams());
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [loadingTrip, setLoadingTrip] = useState(true);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [passengerNames, setPassengerNames] = useState<
    Record<string, string[]>
  >({});
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [simulatedResult, setSimulatedResult] =
    useState<SimulatedPurchaseResult>('confirmed');
  const [rejectedPurchase, setRejectedPurchase] = useState<Purchase | null>(
    null,
  );
  const submitLock = useRef(false);

  useEffect(() => {
    if (tripId === '') {
      return;
    }
    let active = true;
    setLoadingTrip(true);
    setTrip(null);
    setErrorMessage('');
    getTrip(tripId)
      .then((detail) => {
        if (!active) {
          return;
        }
        const nextQuantities: Record<string, number> = {};
        const nextNames: Record<string, string[]> = {};
        for (const type of detail.ticketTypes) {
          nextQuantities[type.id] = 0;
          nextNames[type.id] = [];
        }
        setTrip(detail);
        setQuantities(nextQuantities);
        setPassengerNames(nextNames);
        setContactName('');
        setContactEmail('');
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(messageFrom(error));
        }
      })
      .finally(() => {
        if (active) {
          setLoadingTrip(false);
        }
      });
    return () => {
      active = false;
    };
  }, [tripId]);

  function changeQuantity(ticketTypeId: string, requested: number): void {
    if (!trip || submitting) {
      return;
    }
    const ticketType = trip.ticketTypes.find(
      (type) => type.id === ticketTypeId,
    );
    if (!ticketType) {
      return;
    }
    const cap = quantityCap(
      ticketTypeId,
      trip.ticketTypes,
      quantities,
      ticketType.available,
      trip.maxTicketsPerPurchase,
    );
    const next = Math.max(0, Math.min(cap, requested));
    setQuantities((current) => ({ ...current, [ticketTypeId]: next }));
    setPassengerNames((current) => {
      const names = (current[ticketTypeId] ?? []).slice(0, next);
      while (names.length < next) {
        names.push('');
      }
      return { ...current, [ticketTypeId]: names };
    });
  }

  const totalTickets = trip
    ? trip.ticketTypes.reduce(
        (sum, type) => sum + (quantities[type.id] ?? 0),
        0,
      )
    : 0;
  const totalCents = trip
    ? trip.ticketTypes.reduce(
        (sum, type) => sum + type.priceCents * (quantities[type.id] ?? 0),
        0,
      )
    : 0;
  const passengersComplete = trip
    ? trip.ticketTypes.every((type) => {
        const quantity = quantities[type.id] ?? 0;
        const names = passengerNames[type.id] ?? [];
        return (
          names.length === quantity && names.every((name) => name.trim() !== '')
        );
      })
    : false;
  const formComplete =
    totalTickets > 0 &&
    contactName.trim() !== '' &&
    hasEmailShape(contactEmail) &&
    passengersComplete;

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitLock.current || submitting || !formComplete || !trip) {
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setErrorMessage('');
    setRejectedPurchase(null);
    setSimulatedPurchaseResult(simulatedResult);
    const items = trip.ticketTypes
      .filter((type) => (quantities[type.id] ?? 0) > 0)
      .map((type) => ({
        ticketTypeId: type.id,
        quantity: quantities[type.id] ?? 0,
        passengerNames: passengerNames[type.id] ?? [],
      }));
    const pending = wait(PURCHASE_LOADING_MS);
    try {
      const purchase = await createWebPurchase({
        tripId: trip.id,
        contact: {
          name: contactName.trim(),
          email: contactEmail.trim(),
        },
        items,
        payment: { token: getPaymentToken() },
      });
      await pending;
      if (purchase.status === 'REJECTED') {
        setRejectedPurchase(purchase);
        return;
      }
      router.push(`/purchases/${purchase.folio}`);
    } catch (error: unknown) {
      await pending;
      setErrorMessage(messageFrom(error));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  function retryRejectedPurchase(): void {
    setRejectedPurchase(null);
    setErrorMessage('');
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">{texts.purchase.title}</h1>
      <p className="mt-2 text-sm text-neutral-700">
        {texts.purchase.demoNotice}
      </p>

      {loadingTrip ? (
        <p className="mt-6" role="status">
          {texts.purchase.loadingTrip}
        </p>
      ) : null}

      {!loadingTrip && trip === null ? (
        <p className="mt-6" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {trip !== null && rejectedPurchase !== null ? (
        <section className="mt-6 grid gap-4" role="alert">
          <h2 className="text-xl font-semibold">
            {texts.purchase.rejectedTitle}
          </h2>
          <p>{texts.purchase.rejectedBody}</p>
          <p className="text-sm text-neutral-700">
            {texts.purchase.folioReference(rejectedPurchase.folio)}
          </p>
          <button
            type="button"
            className="w-fit border border-neutral-900 bg-neutral-900 px-4 py-2 text-white focus-visible:outline"
            onClick={retryRejectedPurchase}
          >
            {texts.purchase.retry}
          </button>
        </section>
      ) : null}

      {trip !== null && rejectedPurchase === null ? (
        <form
          className="mt-6 grid gap-6"
          aria-busy={submitting}
          onSubmit={(event) => {
            void onSubmit(event);
          }}
        >
          <section className="grid gap-1">
            <p className="font-medium">
              {trip.origin} → {trip.destination}
            </p>
            <p>
              {`${texts.search.departureLabel}: ${formatLocalDeparture(trip.departureAt, trip.originTimezone)}`}
            </p>
            <p>{texts.purchase.maxPerPurchase(trip.maxTicketsPerPurchase)}</p>
            {trip.soldOut ? (
              <p className="font-semibold">{texts.search.soldOut}</p>
            ) : null}
          </section>

          <fieldset className="grid gap-4 border-0 p-0" disabled={submitting}>
            <legend className="text-lg font-semibold">
              {texts.purchase.quantitiesTitle}
            </legend>
            {totalTickets >= trip.maxTicketsPerPurchase ? (
              <p>{texts.purchase.purchaseMaxReached}</p>
            ) : null}
            <ul className="grid gap-4">
              {trip.ticketTypes.map((type) => {
                const quantity = quantities[type.id] ?? 0;
                const cap = quantityCap(
                  type.id,
                  trip.ticketTypes,
                  quantities,
                  type.available,
                  trip.maxTicketsPerPurchase,
                );
                return (
                  <li key={type.id} className="grid gap-2">
                    <p>
                      {type.name}
                      {' · '}
                      {formatPrice(type.priceCents)}
                      {' · '}
                      {texts.search.availableCount(type.available)}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className={stepClassName}
                        aria-label={texts.purchase.decreaseQuantity(type.name)}
                        disabled={submitting || quantity <= 0}
                        onClick={() => {
                          changeQuantity(type.id, quantity - 1);
                        }}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={cap}
                        value={quantity}
                        aria-label={texts.purchase.quantityLabel(type.name)}
                        disabled={submitting}
                        onChange={(event) => {
                          const parsed = Number.parseInt(
                            event.target.value,
                            10,
                          );
                          changeQuantity(
                            type.id,
                            Number.isNaN(parsed) ? 0 : parsed,
                          );
                        }}
                        className={`${fieldClassName} w-20`}
                      />
                      <button
                        type="button"
                        className={stepClassName}
                        aria-label={texts.purchase.increaseQuantity(type.name)}
                        disabled={submitting || quantity >= cap}
                        onClick={() => {
                          changeQuantity(type.id, quantity + 1);
                        }}
                      >
                        +
                      </button>
                    </div>
                    {quantity >= type.available ? (
                      <p>{texts.purchase.noMoreSeats}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </fieldset>

          {totalTickets > 0 ? (
            <fieldset className="grid gap-4 border-0 p-0" disabled={submitting}>
              <legend className="text-lg font-semibold">
                {texts.purchase.passengersTitle}
              </legend>
              {trip.ticketTypes.flatMap((type) => {
                const names = passengerNames[type.id] ?? [];
                return names.map((name, index) => (
                  <label key={`${type.id}-${index}`} className="grid gap-1">
                    <span>
                      {texts.purchase.passengerLabel(index + 1, type.name)}
                    </span>
                    <input
                      value={name}
                      autoComplete="name"
                      disabled={submitting}
                      className={`${fieldClassName} w-full`}
                      onChange={(event) => {
                        const value = event.target.value;
                        setPassengerNames((current) => {
                          const next = [...(current[type.id] ?? [])];
                          next[index] = value;
                          return { ...current, [type.id]: next };
                        });
                      }}
                    />
                  </label>
                ));
              })}
            </fieldset>
          ) : null}

          <fieldset className="grid gap-4 border-0 p-0" disabled={submitting}>
            <legend className="text-lg font-semibold">
              {texts.purchase.contactTitle}
            </legend>
            <label className="grid gap-1">
              <span>{texts.purchase.contactNameLabel}</span>
              <input
                name="contactName"
                value={contactName}
                autoComplete="name"
                disabled={submitting}
                onChange={(event) => {
                  setContactName(event.target.value);
                }}
                className={`${fieldClassName} w-full`}
              />
            </label>
            <label className="grid gap-1">
              <span>{texts.purchase.contactEmailLabel}</span>
              <input
                type="email"
                name="contactEmail"
                value={contactEmail}
                autoComplete="email"
                disabled={submitting}
                onChange={(event) => {
                  setContactEmail(event.target.value);
                }}
                className={`${fieldClassName} w-full`}
              />
            </label>
          </fieldset>

          <section className="grid gap-2" aria-live="polite">
            <h2 className="text-lg font-semibold">
              {texts.purchase.breakdownTitle}
            </h2>
            <ul className="grid gap-1">
              {trip.ticketTypes.map((type) => {
                const quantity = quantities[type.id] ?? 0;
                if (quantity <= 0) {
                  return null;
                }
                return (
                  <li key={type.id}>
                    {`${type.name}: ${formatPrice(type.priceCents)} × ${quantity} = ${formatPrice(type.priceCents * quantity)}`}
                  </li>
                );
              })}
            </ul>
            <p className="font-medium">
              {`${texts.purchase.totalLabel}: ${formatPrice(totalCents)}`}
            </p>
          </section>

          <label className="grid gap-1">
            <span>{texts.purchase.simulatedResultLabel}</span>
            <select
              value={simulatedResult}
              disabled={submitting}
              onChange={(event) => {
                const value = event.target.value;
                if (isSimulatedPurchaseResult(value)) {
                  setSimulatedResult(value);
                }
              }}
              className={fieldClassName}
            >
              {SIMULATED_PURCHASE_RESULTS.map((result) => (
                <option key={result} value={result}>
                  {texts.purchase.simulatedResultOption[result]}
                </option>
              ))}
            </select>
            <span className="text-sm text-neutral-700">
              {texts.purchase.simulatedResultNotice}
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting || !formComplete}
            className="w-fit border border-neutral-900 bg-neutral-900 px-4 py-2 text-white focus-visible:outline disabled:cursor-not-allowed disabled:border-neutral-300 disabled:bg-neutral-300 disabled:text-neutral-700"
          >
            {submitting ? texts.purchase.submitting : texts.purchase.submit}
          </button>
          {submitting ? <p role="status">{texts.purchase.submitting}</p> : null}
          {errorMessage !== '' ? <p role="alert">{errorMessage}</p> : null}
        </form>
      ) : null}
    </main>
  );
}
