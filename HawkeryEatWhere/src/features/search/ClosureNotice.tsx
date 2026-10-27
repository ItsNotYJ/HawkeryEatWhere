import type { ClosureRecord } from '../../lib/centreData/models'
import { isConfirmedPeriod, todayIso } from '../../lib/dates'
import { AvailabilityLabel } from './AvailabilityLabel'
import type { Availability } from './logic/availability'

// Published future dates remain useful when current availability cannot be verified.
// Label stale records explicitly; a missing schedule never implies the centre is open.
export default function ClosureNotice({ closure, availability, selectedDate = todayIso() }: { closure?: ClosureRecord; availability: Availability; selectedDate?: string }) {
  const next = closure?.periods.filter(isConfirmedPeriod).filter(period => period.startDate > selectedDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
  const format = (value: string) => new Date(`${value}T00:00:00+08:00`).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' })
  if (availability === 'closed') return <AvailabilityLabel availability={availability} />
  if (next) return <span className="availability availability-closingSoon">{availability === 'unavailable' ? 'Recorded upcoming closure' : 'Upcoming closure'}: {format(next.startDate)}{next.endDate !== next.startDate ? ` – ${format(next.endDate)}` : ''}{availability === 'unavailable' ? ' (check latest dates)' : ''}</span>
  return null
}
