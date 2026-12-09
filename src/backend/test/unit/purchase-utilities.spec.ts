import { generateFolio, normalizeFolio } from '../../src/purchases/folio';
import { maskEmail } from '../../src/purchases/mask-email';
import { calculatePurchaseTotalCents } from '../../src/purchases/purchase-total';

const FOLIO_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const AMBIGUOUS_CHARACTERS = ['0', 'O', '1', 'I', 'L'] as const;

describe('utilidades de compra', () => {
  it('RF-13: longitud, alfabeto y sin ambiguos', () => {
    const folios = Array.from({ length: 64 }, () => generateFolio());

    for (const folio of folios) {
      expect(folio).toHaveLength(8);
      expect(folio).toBe(folio.toUpperCase());
      for (const character of folio) {
        expect(FOLIO_ALPHABET).toContain(character);
      }
      for (const ambiguous of AMBIGUOUS_CHARACTERS) {
        expect(folio).not.toContain(ambiguous);
      }
    }

    expect(new Set(folios).size).toBeGreaterThan(1);
  });

  it('RF-62: s***@gmail.com', () => {
    expect(maskEmail('sebastian@gmail.com')).toBe('s***@gmail.com');
  });

  it('RF-60: recorta y pasa a mayúsculas', () => {
    expect(normalizeFolio('  k7xm4qpa  ')).toBe('K7XM4QPA');
  });

  it('RF-15: suma precio × cantidad por tipo', () => {
    expect(
      calculatePurchaseTotalCents([
        { unitPriceCents: 65_000, quantity: 2 },
        { unitPriceCents: 95_000, quantity: 1 },
      ]),
    ).toBe(225_000);
  });
});
