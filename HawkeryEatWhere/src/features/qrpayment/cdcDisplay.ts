import { parseSgdToCents } from './money'
/** Display only payload construction. This module has no mutation or purchase operation dependency. */
export function cdcDisplayPayload(input: string, availableCents: number): { payload: string; cents: number } | { error: string } {
  const parsed = parseSgdToCents(input, Number.MAX_SAFE_INTEGER)
  if (!parsed.ok) return { error: 'Enter a valid amount greater than zero with at most two decimal places.' }
  if (parsed.cents > availableCents) return { error: 'The proposed amount exceeds the available CDC balance.' }
  return { cents: parsed.cents, payload: `HEW-CDC-DISPLAY:${parsed.cents}` }
}
