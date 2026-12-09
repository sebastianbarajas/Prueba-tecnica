export function normalizeName(name: string): string {
  const collapsed = name.trim().replace(/ {2,}/g, ' ');
  return collapsed.normalize('NFC').toUpperCase();
}
