export type CdcCategory = 'general' | 'supermarket'
export type CdcQrPayment = {
  token: string
  amountCents: number
  category: CdcCategory
  expiresAt: number
  status: 'pending' | 'scanned' | 'redeemed' | 'cancelled' | 'failed'
  transactionId?: string
}
export type CdcQrPreview = { amountCents: number; category: CdcCategory; merchantName: string }

/** Accepts only opaque server issued CDC payment tokens. Legacy display codes cannot authorize payments. */
export function decodeCdcQr(raw: string): string | null {
  return /^HEW-CDC-PAY:v1:([a-f0-9]{64})$/.exec(raw)?.[1] ?? null
}
