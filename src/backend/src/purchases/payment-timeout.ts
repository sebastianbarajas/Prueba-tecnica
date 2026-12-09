const DEFAULT_PAYMENT_TIMEOUT_MS = 5_000;

export const PURCHASE_SWEEP_MARGIN_MS = 30_000;

export function paymentTimeoutMs(): number {
  const parsed = Number(process.env.PAYMENT_TIMEOUT_MS);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_PAYMENT_TIMEOUT_MS;
  }
  return parsed;
}
