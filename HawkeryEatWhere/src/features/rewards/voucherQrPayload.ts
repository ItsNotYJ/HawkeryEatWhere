export type VoucherQr = { token: string; expiresAt: number; amountCents: number; title: string }
export type VoucherQrPreview = { amountCents: number; title: string; merchantName: string }

/** Accepts only opaque server issued supermarket reward voucher tokens. */
export function decodeVoucherQr(raw: string): string | null {
  return /^HEW-VOUCHER:v1:([a-f0-9]{64})$/.exec(raw)?.[1] ?? null
}
