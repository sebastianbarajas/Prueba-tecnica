import type { ReactNode } from 'react';
import Link from 'next/link';
import { texts } from '../lib/texts';
import './globals.css';

export const metadata = {
  title: texts.appTitle,
  description: texts.appDescription,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <header className="border-b border-neutral-200">
          <nav
            aria-label={texts.nav.ariaLabel}
            className="mx-auto flex max-w-3xl gap-6 p-4"
          >
            <Link href="/" className="underline focus-visible:outline">
              {texts.nav.search}
            </Link>
            <Link href="/purchases" className="underline focus-visible:outline">
              {texts.nav.lookup}
            </Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
