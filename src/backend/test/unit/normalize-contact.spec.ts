import { normalizeEmail } from '../../src/purchases/normalize-email';
import { normalizeName } from '../../src/purchases/normalize-name';

describe('normalización de nombres y correo', () => {
  it('RF-65: " ana   lópez " → "ANA LÓPEZ"', () => {
    expect(normalizeName(' ana   lópez ')).toBe('ANA LÓPEZ');
  });

  it('RF-65: formas Unicode equivalentes quedan iguales', () => {
    const composed = 'lo\u0301pez'.normalize('NFC');
    const decomposed = 'lo\u0301pez'.normalize('NFD');

    expect(composed).not.toBe(decomposed);
    expect(normalizeName(composed)).toBe('LÓPEZ');
    expect(normalizeName(decomposed)).toBe('LÓPEZ');
  });

  it('RF-65: solo espacios → vacío', () => {
    expect(normalizeName('   ')).toBe('');
    expect(normalizeEmail('   ')).toBe('');
  });

  it('RF-65: correo en minúsculas', () => {
    expect(normalizeEmail('  Ana@Example.COM  ')).toBe('ana@example.com');
  });
});
