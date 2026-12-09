'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { getDestinations, getOrigins, searchTrips } from '../lib/api';
import { texts, translateError } from '../lib/texts';
import type {
  DestinationOption,
  OriginOption,
  TripSummary,
} from '../lib/types';

const SEARCH_LOADING_MS = 400;

const fieldClassName =
  'border border-neutral-300 bg-white px-3 py-2 focus-visible:outline disabled:bg-neutral-100';

const priceFormat = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});

function calendarToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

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

export default function HomePage() {
  const [today, setToday] = useState<string | null>(null);
  const [origins, setOrigins] = useState<OriginOption[]>([]);
  const [destinations, setDestinations] = useState<DestinationOption[]>([]);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [date, setDate] = useState('');
  const [loadingOrigins, setLoadingOrigins] = useState(true);
  const [loadingDestinations, setLoadingDestinations] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [results, setResults] = useState<TripSummary[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const destinationRequest = useRef(0);
  const searchLock = useRef(false);

  useEffect(() => {
    let active = true;
    setToday(calendarToday());
    getOrigins()
      .then((items) => {
        if (active) {
          setOrigins(items);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(messageFrom(error));
        }
      })
      .finally(() => {
        if (active) {
          setLoadingOrigins(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function forgetResults(): void {
    setSearched(false);
    setResults([]);
  }

  async function onOriginChange(nextOrigin: string): Promise<void> {
    const requestId = destinationRequest.current + 1;
    destinationRequest.current = requestId;
    setOrigin(nextOrigin);
    setDestination('');
    setDestinations([]);
    setErrorMessage('');
    forgetResults();
    if (nextOrigin === '') {
      setLoadingDestinations(false);
      return;
    }
    setLoadingDestinations(true);
    try {
      const items = await getDestinations(nextOrigin);
      if (destinationRequest.current !== requestId) {
        return;
      }
      setDestinations(items);
    } catch (error: unknown) {
      if (destinationRequest.current !== requestId) {
        return;
      }
      setErrorMessage(messageFrom(error));
    } finally {
      if (destinationRequest.current === requestId) {
        setLoadingDestinations(false);
      }
    }
  }

  const dateTooEarly = today !== null && date !== '' && date < today;
  const canSearch =
    today !== null &&
    origin !== '' &&
    destination !== '' &&
    date !== '' &&
    !dateTooEarly &&
    !loadingDestinations &&
    !searching;

  async function onSearch(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (searchLock.current || !canSearch) {
      return;
    }
    searchLock.current = true;
    setSearching(true);
    setErrorMessage('');
    setSearched(false);
    try {
      const [found] = await Promise.all([
        searchTrips({ origin, destination, date }),
        wait(SEARCH_LOADING_MS),
      ]);
      setResults(found);
      setSearched(true);
    } catch (error: unknown) {
      setResults([]);
      setErrorMessage(messageFrom(error));
    } finally {
      searchLock.current = false;
      setSearching(false);
    }
  }

  const destinationPrompt =
    origin === ''
      ? texts.search.destinationNeedsOrigin
      : loadingDestinations
        ? texts.search.loadingDestinations
        : texts.search.destinationPlaceholder;

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">{texts.search.title}</h1>
      <p className="mt-2 text-sm text-neutral-700">{texts.search.demoNotice}</p>

      {loadingOrigins || today === null ? (
        <p className="mt-6" role="status">
          {texts.search.loadingOrigins}
        </p>
      ) : (
        <form
          className="mt-6 grid gap-4"
          onSubmit={(event) => void onSearch(event)}
        >
          <label className="grid gap-1">
            <span>{texts.search.originLabel}</span>
            <select
              name="origin"
              value={origin}
              disabled={searching}
              onChange={(event) => {
                void onOriginChange(event.target.value);
              }}
              className={fieldClassName}
            >
              <option value="">{texts.search.originPlaceholder}</option>
              {origins.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1">
            <span>{texts.search.destinationLabel}</span>
            <select
              name="destination"
              value={destination}
              disabled={searching || origin === '' || loadingDestinations}
              onChange={(event) => {
                setDestination(event.target.value);
                setErrorMessage('');
                forgetResults();
              }}
              className={fieldClassName}
            >
              <option value="">{destinationPrompt}</option>
              {destinations.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1" htmlFor="trip-date">
            <span>{texts.search.dateLabel}</span>
            <input
              id="trip-date"
              type="date"
              name="date"
              value={date}
              min={today}
              disabled={searching}
              aria-invalid={dateTooEarly}
              aria-describedby={dateTooEarly ? 'trip-date-error' : undefined}
              onChange={(event) => {
                setDate(event.target.value);
                setErrorMessage('');
                forgetResults();
              }}
              className={fieldClassName}
            />
          </label>
          {dateTooEarly ? (
            <p id="trip-date-error" role="alert">
              {texts.search.dateBeforeToday}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={!canSearch}
            className="w-fit border border-neutral-900 bg-neutral-900 px-4 py-2 text-white focus-visible:outline disabled:cursor-not-allowed disabled:border-neutral-300 disabled:bg-neutral-300 disabled:text-neutral-700"
          >
            {searching ? texts.search.searching : texts.search.searchButton}
          </button>
        </form>
      )}

      <section className="mt-8" aria-live="polite" aria-busy={searching}>
        {errorMessage !== '' ? <p role="alert">{errorMessage}</p> : null}
        {searching ? <p role="status">{texts.search.searching}</p> : null}
        {searched && !searching && results.length === 0 ? (
          <p>{texts.search.empty}</p>
        ) : null}
        {searched && !searching && results.length > 0 ? (
          <>
            <h2 className="text-xl font-semibold">
              {texts.search.resultsTitle}
            </h2>
            <ul className="mt-4 grid gap-4">
              {results.map((trip) => (
                <li key={trip.id} className="border border-neutral-200 p-4">
                  <p className="font-medium">
                    {`${texts.search.departureLabel}: ${formatLocalDeparture(trip.departureAt, trip.originTimezone)}`}
                  </p>
                  <p>
                    {trip.origin} → {trip.destination}
                  </p>
                  {trip.soldOut ? (
                    <p className="mt-2 font-semibold">{texts.search.soldOut}</p>
                  ) : null}
                  <ul className="mt-3 grid gap-1">
                    {trip.ticketTypes.map((ticketType) => (
                      <li key={ticketType.id}>
                        {ticketType.name}
                        {' · '}
                        {formatPrice(ticketType.priceCents)}
                        {' · '}
                        {texts.search.availableCount(ticketType.available)}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3">
                    <Link
                      href={`/trips/${trip.id}`}
                      className="underline focus-visible:outline"
                      aria-label={`${texts.search.buyLink}, ${formatLocalDeparture(trip.departureAt, trip.originTimezone)}`}
                    >
                      {texts.search.buyLink}
                    </Link>
                  </p>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </main>
  );
}
