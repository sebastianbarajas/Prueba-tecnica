import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useParams, useRouter } from 'next/navigation';
import TripPurchasePage from '../../app/trips/[tripId]/page';
import { createWebPurchase, getTrip } from '../../lib/api';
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

const confirmedPurchase: Purchase = {
  folio: 'DPUXKGA7',
  status: 'CONFIRMED',
  channel: 'WEB',
  trip: {
    id: trip.id,
    origin: trip.origin,
    destination: trip.destination,
    originTimezone: trip.originTimezone,
    departureAt: trip.departureAt,
  },
  contact: {
    name: 'ANA LÓPEZ',
    email: 'a***@gmail.com',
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
      id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      ticketType: 'General',
      passengerName: 'ANA LÓPEZ',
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
    bfcacheId: 'purchase-page-test',
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve: (value: T) => void = () => {
    throw new Error('Deferred resolve was called before the promise started');
  };
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function quantityInput(ticketName: string): HTMLInputElement {
  const input = screen.getByLabelText(`Cantidad de ${ticketName}`);
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Quantity field is not an input');
  }
  return input;
}

function increaseButton(ticketName: string): HTMLButtonElement {
  const button = screen.getByRole('button', {
    name: `Agregar un boleto de ${ticketName}`,
  });
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error('Increase control is not a button');
  }
  return button;
}

function submitButton(name: string): HTMLButtonElement {
  const button = screen.getByRole('button', { name });
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error('Submit control is not a button');
  }
  return button;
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

async function fillPurchasableForm(): Promise<void> {
  setQuantity('General', 1);
  fireEvent.change(screen.getByLabelText('Pasajero 1 (General)'), {
    target: { value: 'Ana López' },
  });
  fireEvent.change(screen.getByLabelText('Nombre'), {
    target: { value: 'Ana López' },
  });
  fireEvent.change(screen.getByLabelText('Correo'), {
    target: { value: 'ana@gmail.com' },
  });
}

describe('página de compra', () => {
  beforeEach(() => {
    getTripMock.mockReset();
    createWebPurchaseMock.mockReset();
    pushMock.mockReset();
    jest.mocked(useParams).mockReset();
    jest.mocked(useRouter).mockReset();
    jest.mocked(useParams).mockReturnValue({ tripId: TRIP_ID });
    jest.mocked(useRouter).mockReturnValue(routerDouble());
    getTripMock.mockResolvedValue(trip);
    createWebPurchaseMock.mockResolvedValue(confirmedPurchase);
  });

  it('RF-39: no permite superar el máximo', async () => {
    await renderPurchasePage();
    expect(screen.getByText('Máximo por compra: 10 boletos')).toBeTruthy();

    setQuantity('General', 11);
    expect(quantityInput('General').value).toBe('10');
    expect(increaseButton('General').disabled).toBe(true);
    expect(increaseButton('Preferente').disabled).toBe(true);
    expect(
      screen.getByText(
        'No puedes sumar más boletos que el máximo de esta compra.',
      ),
    ).toBeTruthy();

    setQuantity('General', 8);
    setQuantity('Preferente', 5);
    expect(quantityInput('General').value).toBe('8');
    expect(quantityInput('Preferente').value).toBe('2');
    expect(increaseButton('General').disabled).toBe(true);
    expect(increaseButton('Preferente').disabled).toBe(true);

    setQuantity('General', 7);
    expect(quantityInput('General').value).toBe('7');
    expect(quantityInput('Preferente').value).toBe('2');
    expect(
      screen.queryByText(
        'No puedes sumar más boletos que el máximo de esta compra.',
      ),
    ).toBeNull();
    expect(increaseButton('General').disabled).toBe(false);
    expect(increaseButton('Preferente').disabled).toBe(false);

    fireEvent.click(increaseButton('General'));
    expect(quantityInput('General').value).toBe('8');
    expect(increaseButton('Preferente').disabled).toBe(true);
    fireEvent.click(increaseButton('Preferente'));
    expect(quantityInput('Preferente').value).toBe('2');
  });

  it('RF-61: desglose y total', async () => {
    await renderPurchasePage();
    expect(screen.getByRole('heading', { name: 'Desglose' })).toBeTruthy();
    expect(screen.getByText('Total: $0.00')).toBeTruthy();
    expect(screen.queryByText(/^General:/)).toBeNull();
    expect(screen.queryByText(/^Preferente:/)).toBeNull();

    setQuantity('General', 2);
    setQuantity('Preferente', 1);
    expect(screen.getByText('General: $650.00 × 2 = $1,300.00')).toBeTruthy();
    expect(screen.getByText('Preferente: $950.00 × 1 = $950.00')).toBeTruthy();
    expect(screen.getByText('Total: $2,250.00')).toBeTruthy();
    expect(submitButton('Enviar compra').disabled).toBe(true);

    setQuantity('Preferente', 0);
    setQuantity('General', 1);
    expect(screen.getByText('General: $650.00 × 1 = $650.00')).toBeTruthy();
    expect(screen.queryByText(/^Preferente:/)).toBeNull();
    expect(screen.getByText('Total: $650.00')).toBeTruthy();
  });

  it('RF-40: no permite reenviar mientras carga', async () => {
    const pending = deferred<Purchase>();
    createWebPurchaseMock.mockReturnValue(pending.promise);
    await renderPurchasePage();
    await fillPurchasableForm();

    expect(submitButton('Enviar compra').disabled).toBe(false);
    fireEvent.click(submitButton('Enviar compra'));

    const sending = await screen.findByRole('button', {
      name: 'Enviando la compra…',
    });
    expect(sending).toBeInstanceOf(HTMLButtonElement);
    expect((sending as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Enviando la compra…');
    expect(quantityInput('General').disabled).toBe(true);
    expect(createWebPurchaseMock).toHaveBeenCalledTimes(1);
    expect(createWebPurchaseMock).toHaveBeenCalledWith({
      tripId: TRIP_ID,
      contact: { name: 'Ana López', email: 'ana@gmail.com' },
      items: [
        {
          ticketTypeId: GENERAL_ID,
          quantity: 1,
          passengerNames: ['Ana López'],
        },
      ],
      payment: { token: 'tok_simulated' },
    });

    fireEvent.click(sending);
    expect(createWebPurchaseMock).toHaveBeenCalledTimes(1);

    pending.resolve(confirmedPurchase);
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith('/purchases/DPUXKGA7');
    });
  });
});
