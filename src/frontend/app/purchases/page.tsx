'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { texts } from '../../lib/texts';

const LOOKUP_LOADING_MS = 800;

const fieldClassName =
  'border border-neutral-300 bg-white px-3 py-2 focus-visible:outline disabled:bg-neutral-100';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export default function PurchaseLookupPage() {
  const router = useRouter();
  const [folio, setFolio] = useState('');
  const [consulting, setConsulting] = useState(false);
  const consultLock = useRef(false);

  async function onLookup(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const normalized = folio.trim().toUpperCase();
    if (consultLock.current || normalized === '') {
      return;
    }
    consultLock.current = true;
    setConsulting(true);
    try {
      await wait(LOOKUP_LOADING_MS);
      router.push(`/purchases/${encodeURIComponent(normalized)}`);
    } finally {
      consultLock.current = false;
      setConsulting(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">{texts.lookup.title}</h1>
      <p className="mt-2 text-sm text-neutral-700">{texts.lookup.demoNotice}</p>

      <form
        className="mt-6 grid gap-4"
        aria-busy={consulting}
        onSubmit={(event) => {
          void onLookup(event);
        }}
      >
        <label className="grid gap-1" htmlFor="purchase-folio">
          <span>{texts.lookup.folioLabel}</span>
          <input
            id="purchase-folio"
            name="folio"
            type="text"
            value={folio}
            autoComplete="off"
            disabled={consulting}
            onChange={(event) => {
              setFolio(event.target.value);
            }}
            className={fieldClassName}
          />
        </label>
        <button
          type="submit"
          disabled={consulting || folio.trim() === ''}
          className="w-fit border border-neutral-900 bg-neutral-900 px-4 py-2 text-white focus-visible:outline disabled:cursor-not-allowed disabled:border-neutral-300 disabled:bg-neutral-300 disabled:text-neutral-700"
        >
          {consulting ? texts.lookup.consulting : texts.lookup.submit}
        </button>
        {consulting ? <p role="status">{texts.lookup.consulting}</p> : null}
      </form>
    </main>
  );
}
