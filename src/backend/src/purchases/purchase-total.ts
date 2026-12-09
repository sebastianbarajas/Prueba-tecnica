export interface PurchaseTotalLine {
  unitPriceCents: number;
  quantity: number;
}

export function calculatePurchaseTotalCents(
  lines: readonly PurchaseTotalLine[],
): number {
  return lines.reduce(
    (total, line) => total + line.unitPriceCents * line.quantity,
    0,
  );
}
