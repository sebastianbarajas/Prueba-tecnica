'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getPurchase } from '../../../lib/api';
import { texts, translateError } from '../../../lib/texts';
import type { Purchase } from '../../../lib/types';

const LOOKUP_LOADING_MS = 400;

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

function folioFrom(params: ReturnType<typeof useParams>): string {
  const value = params.folio;
  return typeof value === 'string' ? value : '';
}

function messageFrom(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return translateError('INTERNAL_ERROR');
}

function pageTitle(purchase: Purchase | null): string {
  if (purchase?.status === 'CONFIRMED') {
    return texts.confirmed.title;
  }
  if (purchase?.status === 'REJECTED') {
    return texts.lookup.rejectedTitle;
  }
  return texts.lookup.title;
}

export default function ConfirmedPurchasePage() {
  const folio = folioFrom(useParams());
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (folio === '') {
      return;
    }
    let active = true;
    setLoading(true);
    setPurchase(null);
    setErrorMessage('');
    Promise.all([getPurchase(folio), wait(LOOKUP_LOADING_MS)])
      .then(([found]) => {
        if (active) {
          setPurchase(found);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(messageFrom(error));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [folio]);

  const confirmed = purchase?.status === 'CONFIRMED' ? purchase : null;

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">{pageTitle(purchase)}</h1>
      <p className="mt-2 text-sm text-neutral-700">
        {confirmed !== null
          ? texts.confirmed.demoNotice
          : texts.lookup.resultNotice}
      </p>

      {loading ? (
        <p className="mt-6" role="status">
          {texts.confirmed.loading}
        </p>
      ) : null}

      {!loading && errorMessage !== '' ? (
        <p className="mt-6" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {!loading && purchase !== null ? (
        <section className="mt-6 grid gap-4">
          <p className="text-xl font-semibold">
            {texts.confirmed.folioLine(purchase.folio)}
          </p>
          <dl className="grid gap-3">
            <div>
              <dt className="text-sm text-neutral-700">
                {texts.lookup.statusLabel}
              </dt>
              <dd>{texts.lookup.status[purchase.status]}</dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-700">
                {texts.lookup.tripLabel}
              </dt>
              <dd>
                {texts.lookup.tripLine(
                  purchase.trip.origin,
                  purchase.trip.destination,
                )}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-700">
                {texts.search.departureLabel}
              </dt>
              <dd>
                {formatLocalDeparture(
                  purchase.trip.departureAt,
                  purchase.trip.originTimezone,
                )}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-700">
                {texts.lookup.contactLabel}
              </dt>
              <dd>{purchase.contact.name}</dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-700">
                {texts.lookup.emailLabel}
              </dt>
              <dd>{purchase.contact.email}</dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-700">
                {texts.purchase.totalLabel}
              </dt>
              <dd>{formatPrice(purchase.totalCents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-700">
                {texts.lookup.channelLabel}
              </dt>
              <dd>{texts.lookup.channel[purchase.channel]}</dd>
            </div>
          </dl>

          {confirmed !== null ? (
            <>
              <h2 className="text-lg font-semibold">
                {texts.confirmed.ticketsTitle}
              </h2>
              <ul className="grid gap-2">
                {(confirmed.tickets ?? []).map((ticket) => (
                  <li key={ticket.id}>
                    <p>
                      {texts.confirmed.ticketLine(
                        ticket.ticketType,
                        ticket.passengerName,
                      )}
                    </p>
                    <p className="text-sm text-neutral-700">
                      {texts.lookup.ticketId(ticket.id)}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}

      {!loading ? (
        <p className="mt-6">
          <Link href="/purchases" className="underline focus-visible:outline">
            {texts.lookup.another}
          </Link>
        </p>
      ) : null}
    </main>
  );
}
