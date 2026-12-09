import { texts, translateError } from '../../lib/texts';

describe('catálogo de mensajes', () => {
  it('RF-42: muestra cupo insuficiente en español', () => {
    expect(translateError('INSUFFICIENT_CAPACITY')).toBe(
      'No hay cupo suficiente.',
    );
  });

  it('RF-42: muestra viaje ya salido en español', () => {
    expect(translateError('TRIP_DEPARTED')).toBe('El viaje ya salió.');
  });

  it('RF-42: muestra datos inválidos en español', () => {
    expect(translateError('VALIDATION_ERROR')).toBe('Los datos son inválidos.');
  });

  it('RNF-3: la navegación está en español', () => {
    expect(texts.nav.search).toBe('Buscar viajes');
    expect(texts.nav.lookup).toBe('Consultar por folio');
  });

  it('RNF-3: un código desconocido se explica en español', () => {
    expect(translateError('UNKNOWN_CODE')).toBe('Ocurrió un error interno.');
  });
});
