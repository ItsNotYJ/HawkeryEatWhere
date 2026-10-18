import { merchantSeed, type Merchant } from './merchantSeed'
export type MerchantQrPayload = { merchantId: string }
/** Decodes only the exact simulated merchant prefix and an opaque identifier. */
export function decodeMerchantPayload(raw: string): MerchantQrPayload | null {
  const match = /^HEW-MERCHANT:([a-zA-Z0-9_-]+)$/.exec(raw)
  return match ? { merchantId: match[1] } : null
}
/** Resolves a decoded identifier against the simulated catalogue, unknown identifiers return null. */
export function resolveMerchant(payload: MerchantQrPayload | null, seed: Merchant[] = merchantSeed): Merchant | null {
  return payload ? seed.find(merchant => merchant.id === payload.merchantId && merchant.qrPayload === `HEW-MERCHANT:${payload.merchantId}`) ?? null : null
}
