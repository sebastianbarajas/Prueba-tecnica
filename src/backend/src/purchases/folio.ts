import { randomInt } from 'node:crypto';

/** Uppercase alphabet without 0, O, 1, I or L (31 characters). */
export const FOLIO_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const FOLIO_LENGTH = 8;

export function generateFolio(): string {
  return Array.from({ length: FOLIO_LENGTH }, () => {
    return FOLIO_ALPHABET[randomInt(FOLIO_ALPHABET.length)];
  }).join('');
}

export function normalizeFolio(folio: string): string {
  return folio.trim().toUpperCase();
}
