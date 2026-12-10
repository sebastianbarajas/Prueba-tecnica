import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useParams, useRouter } from 'next/navigation';
import TripPurchasePage from '../../app/trips/[tripId]/page';
import { createWebPurchase, getTrip } from '../../lib/api';
import { ApiError } from '../../lib/api-error';
import type { Purchase, TripDetail } from '../../lib/types';

jest.mock('next/navigation', () => ({
  useParams: jest.fn(),
  useRouter: jest.fn(),
}));

jest.mock('../../lib/api', () => ({
  getTrip: jest.fn(),
  createWebPurchase: jest.fn(),
}));

const getTripMock = jest.mocked(getTrip);
const createWebPurchaseMock = jest.mocked(createWebPurchase);
const pushMock = jest.fn();

const TRIP_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const GENERAL_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const PREFERENTE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

const trip: TripDetail = {
  id: TRIP_ID,
  origin: 'Mérida',
  destination: 'Cancún',
  originTimezone: 'America/Merida',
  departureAt: '2026-12-10T14:30:00.000Z',
  soldOut: false,
  maxTicketsPerPurchase: 10,
  ticketTypes: [
    {
      id: GENERAL_ID,
      name: 'General',
      priceCents: 65000,
      available: 30,
    },
    {
      id: PREFERENTE_ID,
      name: 'Preferente',
      priceCents: 95000,
      available: 20,
    },
  ],
};

const rejectedPurchase: Purchase = {
  folio: 'ECFE59NB',
  status: 'REJECTED',
  channel: 'WEB',
  trip: {
    id: trip.id,
    origin: trip.origin,
    destination: trip.destination,
    originTimezone: trip.originTimezone,
    departureAt: trip.departureAt,
  },
  contact: {
    name: 'LUIS PÉREZ',
    email: 'l***@example.com',
  },
  items: [
    {
      ticketTypeId: GENERAL_ID,
      name: 'General',
      quantity: 1,
      unitPriceCents: 65000,
    },
  ],
  totalCents: 65000,
  tickets: [
    {
      id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc9',
      ticketType: 'General',
      passengerName: 'LUIS PÉREZ',
    },
  ],
  createdAt: '2026-12-09T16:00:00.000Z',
};

function routerDouble(): ReturnType<typeof useRouter> {
  return {
    back: jest.fn(),
    forward: jest.fn(),
    refresh: jest.fn(),
    push: pushMock,
    replace: jest.fn(),
    prefetch: jest.fn(),
    bfcacheId: 'purchase-result-test',
  };
}

function quantityInput(ticketName: string): HTMLInputElement {
  const input = screen.getByLabelText(`Cantidad de ${ticketName}`);
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Quantity field is not an input');
  }
  return input;
}

function inputValue(label: string): string {
  const input = screen.getByLabelText(label);
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Field is not an input');
  }
  return input.value;
}

function setQuantity(ticketName: string, value: number): void {
  fireEvent.change(quantityInput(ticketName), {
    target: { value: String(value) },
  });
}

async function renderPurchasePage(): Promise<void> {
  render(<TripPurchasePage />);
  await screen.findByRole('button', { name: 'Agregar un boleto de General' });
}

function fillPurchase(name: string, email: string): void {
  setQuantity('General', 1);
  fireEvent.change(screen.getByLabelText('Pasajero 1 (General)'), {
    target: { value: name },
  });
  fireEvent.change(screen.getByLabelText('Nombre'), {
    target: { value: name },
  });
  fireEvent.change(screen.getByLabelText('Correo'), {
    target: { value: email },
  });
}

function submitPurchase(): void {
  const button = screen.getByRole('button', { name: 'Enviar compra' });
  fireEvent.click(button);
}

describe('resultado de la compra', () => {
  beforeEach(() => {
    getTripMock.mockReset();
    createWebPurchaseMock.mockReset();
    pushMock.mockReset();
    jest.mocked(useParams).mockReset();
    jest.mocked(useRouter).mockReset();
    jest.mocked(useParams).mockReturnValue({ tripId: TRIP_ID });
    jest.mocked(useRouter).mockReturnValue(routerDouble());
    getTripMock.mockResolvedValue(trip);
  });

  it('RF-42: mensaje en español por código (INSUFFICIENT_CAPACITY, TRIP_DEPARTED, VALIDATION_ERROR)', async () => {
    const failures = [
      {
        status: 409,
        code: 'INSUFFICIENT_CAPACITY',
        message: 'No hay cupo suficiente.',
      },
      {
        status: 409,
        code: 'TRIP_DEPARTED',
        message: 'El viaje ya salió.',
      },
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Los datos son inválidos.',
      },
    ] as const;

    await renderPurchasePage();
    fillPurchase('Ana López', 'ana@gmail.com');

    for (const [index, failure] of failures.entries()) {
      createWebPurchaseMock.mockRejectedValueOnce(
        new ApiError(failure.status, failure.code),
      );
      submitPurchase();

      await waitFor(
        () => {
          expect(screen.getByRole('alert').textContent).toBe(failure.message);
        },
        { timeout: 3000 },
      );

      expect(screen.queryByText(/Folio de referencia/)).toBeNull();
      expect(
        screen.queryByRole('heading', { name: 'El pago fue rechazado' }),
      ).toBeNull();
      expect(pushMock).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'Enviar compra' }),
      ).toBeTruthy();
      expect(createWebPurchaseMock).toHaveBeenCalledTimes(index + 1);

      for (const earlier of failures.slice(0, index)) {
        expect(screen.queryByText(earlier.message)).toBeNull();
      }
    }
  });

  it('RF-55: rechazo como mensaje principal y folio secundario', async () => {
    createWebPurchaseMock.mockResolvedValue(rejectedPurchase);
    await renderPurchasePage();
    fillPurchase('Luis Pérez', 'luis@example.com');
    submitPurchase();

    const alert = await screen.findByRole('alert', undefined, {
      timeout: 3000,
    });
    const heading = within(alert).getByRole('heading');
    expect(heading.textContent).toBe('El pago fue rechazado');

    expect(
      within(alert).getByText(
        'No se realizó ningún cobro y no se emitieron boletos.',
      ),
    ).toBeTruthy();

    const folio = within(alert).getByText(
      'Folio de referencia para soporte: ECFE59NB',
    );
    expect(folio.tagName).toBe('P');
    expect(
      heading.compareDocumentPosition(folio) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(alert).queryByText('General · LUIS PÉREZ')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enviar compra' })).toBeNull();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('RF-69: reintentar conserva los datos', async () => {
    createWebPurchaseMock.mockResolvedValue(rejectedPurchase);
    await renderPurchasePage();
    fillPurchase('Luis Pérez', 'luis@example.com');
    expect(screen.getByText('Total: $650.00')).toBeTruthy();
    submitPurchase();

    const retry = await screen.findByRole(
      'button',
      { name: 'Intentar de nuevo' },
      { timeout: 3000 },
    );
    expect(screen.getByText('El pago fue rechazado')).toBeTruthy();
    expect(
      screen.getByText('Folio de referencia para soporte: ECFE59NB'),
    ).toBeTruthy();
    fireEvent.click(retry);

    expect(quantityInput('General').value).toBe('1');
    expect(inputValue('Pasajero 1 (General)')).toBe('Luis Pérez');
    expect(inputValue('Nombre')).toBe('Luis Pérez');
    expect(inputValue('Correo')).toBe('luis@example.com');
    expect(screen.getByText('Total: $650.00')).toBeTruthy();
    expect(
      screen.queryByRole('heading', { name: 'El pago fue rechazado' }),
    ).toBeNull();
    expect(screen.queryByText(/Folio de referencia/)).toBeNull();
    expect(createWebPurchaseMock).toHaveBeenCalledTimes(1);
    expect(pushMock).not.toHaveBeenCalled();
  });
});
