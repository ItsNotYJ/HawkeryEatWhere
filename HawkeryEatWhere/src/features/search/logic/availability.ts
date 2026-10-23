// Scheduled availability for one centre on one selected date.
// Only closure periods with both dates decide a status. Publisher data older than
// 24 hours is stale, so it is reported as unavailable instead of current.
import type { ClosureRecord, DatasetSource } from '../../../lib/centreData/models'
import { daysBetweenIso, isConfirmedPeriod } from '../../../lib/dates'

export type Availability = 'open' | 'closingSoon' | 'closed' | 'unavailable'

// Team confirmed default. The window stays configurable between one and seven days.
export const CLOSING_SOON_WINDOW_DAYS = 7

const STALE_AFTER_MS = 24 * 60 * 60 * 1000

export type AvailabilityInput = {
  // Missing means unknown, which is not the same as open.
  closure: ClosureRecord | undefined
  source: DatasetSource | undefined
  selectedDate: string
  now: Date
  closingSoonDays?: number
}

// Derive open, closing soon, closed, or unavailable for the selected date.
// A centre is closed when a confirmed period covers the date. It is closing soon when a
// confirmed period starts after the date and within the window. A period with only one
// known date may still cover the date, so it yields unavailable rather than open.
export function availabilityOn({
  closure,
  source,
  selectedDate,
  now,
  closingSoonDays = CLOSING_SOON_WINDOW_DAYS,
}: AvailabilityInput): Availability {
  if (!source || !closure) return 'unavailable'

  const publishedAt = Date.parse(source.lastUpdatedAt)
  if (!Number.isFinite(publishedAt) || now.getTime() - publishedAt > STALE_AFTER_MS) {
    return 'unavailable'
  }

  const windowDays = Math.min(7, Math.max(1, Math.trunc(closingSoonDays)))
  let closingSoon = false

  for (const period of closure.periods) {
    if (isConfirmedPeriod(period)) {
      if (period.startDate <= selectedDate && selectedDate <= period.endDate) return 'closed'
      if (period.startDate > selectedDate && daysBetweenIso(selectedDate, period.startDate) <= windowDays) {
        closingSoon = true
      }
      continue
    }

    const startsBefore = period.startDate !== null && period.startDate <= selectedDate
    const endsAfter = period.endDate !== null && selectedDate <= period.endDate
    if (startsBefore || endsAfter) return 'unavailable'
  }

  return closingSoon ? 'closingSoon' : 'open'
}
