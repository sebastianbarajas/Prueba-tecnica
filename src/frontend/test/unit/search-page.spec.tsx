import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import HomePage from '../../app/page';
import { getDestinations, getOrigins, searchTrips } from '../../lib/api';
import type { TripSummary } from '../../lib/types';

jest.mock('../../lib/api', () => ({
  getOrigins: jest.fn(),
  getDestinations: jest.fn(),
  searchTrips: jest.fn(),
}));

const getOriginsMock = jest.mocked(getOrigins);
const getDestinationsMock = jest.mocked(getDestinations);
const searchTripsMock = jest.mocked(searchTrips);

const origins = [
  { name: 'Campeche', timezone: 'America/Merida' },
  { name: 'Cancún', timezone: 'America/Cancun' },
  { name: 'Mérida', timezone: 'America/Merida' },
];

const destinationsByOrigin: Record<string, Array<{ name: string }>> = {
  Campeche: [{ name: 'Cancún' }, { name: 'Mérida' }],
  Cancún: [{ name: 'Mérida' }],
  Mérida: [{ name: 'Campeche' }, { name: 'Cancún' }],
};

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function shiftLocalDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (match === null) {
    throw new Error(`Invalid date: ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0');
  const nextDay = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${nextMonth}-${nextDay}`;
}

function optionLabels(select: HTMLElement): string[] {
  if (!(select instanceof HTMLSelectElement)) {
    throw new Error('Destination field is not a select');
  }
  return Array.from(select.options, (option) => option.text);
}

function dateInput(): HTMLInputElement {
  const input = screen.getByLabelText('Fecha');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Date field is not an input');
  }
  return input;
}

function searchButton(name: string): HTMLButtonElement {
  const button = screen.getByRole('button', { name });
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error('Search control is not a button');
  }
  return button;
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

async function renderSearchForm(): Promise<void> {
  render(<HomePage />);
  await screen.findByRole('combobox', { name: 'Origen' });
}

async function selectOrigin(name: string): Promise<HTMLSelectElement> {
  fireEvent.change(screen.getByRole('combobox', { name: 'Origen' }), {
    target: { value: name },
  });
  await waitFor(() => {
    const destination = screen.getByRole('combobox', { name: 'Destino' });
    expect(destination).toBeInstanceOf(HTMLSelectElement);
    expect((destination as HTMLSelectElement).disabled).toBe(false);
  });
  const destination = screen.getByRole('combobox', { name: 'Destino' });
  if (!(destination instanceof HTMLSelectElement)) {
    throw new Error('Destination field is not a select');
  }
  return destination;
}

describe('página de búsqueda', () => {
  beforeEach(() => {
    getOriginsMock.mockReset();
    getDestinationsMock.mockReset();
    searchTripsMock.mockReset();
    getOriginsMock.mockResolvedValue(origins);
    getDestinationsMock.mockImplementation((origin: string) =>
      Promise.resolve(destinationsByOrigin[origin] ?? []),
    );
    searchTripsMock.mockResolvedValue([]);
  });

  it('RF-68: fecha mínima hoy', async () => {
    await renderSearchForm();
    const today = localToday();
    expect(dateInput().min).toBe(today);

    await selectOrigin('Mérida');
    fireEvent.change(screen.getByRole('combobox', { name: 'Destino' }), {
      target: { value: 'Cancún' },
    });
    fireEvent.change(dateInput(), {
      target: { value: shiftLocalDate(today, -1) },
    });

    expect(dateInput().min).toBe(today);
    expect(dateInput().getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByText('No puedes elegir una fecha anterior a hoy.'),
    ).toBeTruthy();
    expect(searchButton('Buscar').disabled).toBe(true);

    fireEvent.change(dateInput(), { target: { value: today } });
    expect(
      screen.queryByText('No puedes elegir una fecha anterior a hoy.'),
    ).toBeNull();
    expect(dateInput().getAttribute('aria-invalid')).not.toBe('true');
    expect(searchButton('Buscar').disabled).toBe(false);
  });

  it('RF-50: destinos según el origen', async () => {
    await renderSearchForm();
    const destination = screen.getByRole('combobox', { name: 'Destino' });
    expect((destination as HTMLSelectElement).disabled).toBe(true);
    expect(optionLabels(destination)).toEqual(['Elige primero un origen']);
    expect(getDestinationsMock).not.toHaveBeenCalled();

    const merida = await selectOrigin('Mérida');
    expect(getDestinationsMock).toHaveBeenCalledWith('Mérida');
    expect(optionLabels(merida)).toEqual([
      'Elige un destino',
      'Campeche',
      'Cancún',
    ]);

    const cancun = await selectOrigin('Cancún');
    expect(getDestinationsMock).toHaveBeenLastCalledWith('Cancún');
    expect(optionLabels(cancun)).toEqual(['Elige un destino', 'Mérida']);
  });

  it('RF-40: botón deshabilitado durante la búsqueda', async () => {
    const pending = deferred<TripSummary[]>();
    searchTripsMock.mockReturnValue(pending.promise);
    await renderSearchForm();
    const today = localToday();
    await selectOrigin('Mérida');
    fireEvent.change(screen.getByRole('combobox', { name: 'Destino' }), {
      target: { value: 'Cancún' },
    });
    fireEvent.change(dateInput(), { target: { value: today } });

    expect(searchButton('Buscar').disabled).toBe(false);
    fireEvent.click(searchButton('Buscar'));

    const searching = await screen.findByRole('button', {
      name: 'Buscando viajes…',
    });
    expect(searching).toBeInstanceOf(HTMLButtonElement);
    expect((searching as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Buscando viajes…');
    expect(searchTripsMock).toHaveBeenCalledTimes(1);
    expect(searchTripsMock).toHaveBeenCalledWith({
      origin: 'Mérida',
      destination: 'Cancún',
      date: today,
    });

    fireEvent.click(searching);
    expect(searchTripsMock).toHaveBeenCalledTimes(1);

    pending.resolve([]);
    await waitFor(() => {
      expect(searchButton('Buscar').disabled).toBe(false);
    });
  });
});
