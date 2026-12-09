import type { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Venta de boletos',
  description: 'Búsqueda y compra de boletos de viaje',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
