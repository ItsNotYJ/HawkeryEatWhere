import { parseSgdToCents } from './money'
/** Builds a category specific display payload from an SGD amount and available cents. Invalid amounts return an error, no records change. */
export function cdcDisplayPayload(input: string, availableCents: number, category: 'general' | 'supermarket'): { payload: string; cents: number } | { error: string } {
  const parsed = parseSgdToCents(input, Number.MAX_SAFE_INTEGER)
  if (!parsed.ok) return { error: 'Enter a valid amount greater than zero with at most two decimal places.' }
  if (parsed.cents > availableCents) return { error: 'The amount exceeds the available CDC balance.' }
  return { cents: parsed.cents, payload: `HEW-CDC-DISPLAY:${category}:${parsed.cents}` }
}
