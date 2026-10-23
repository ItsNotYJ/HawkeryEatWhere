// Shared availability icon and label.
// The icon and the word both carry the status, so colour is never the only cue.
// The unknown state uses amber, which is dark enough to keep the label readable.
import type { Availability } from './logic/availability'
import { AVAILABILITY_LABELS } from './format'

// One stroke icon per state, drawn on the same 24 unit grid so they match.
export function AvailabilityIcon({ availability }: { availability: Availability }) {
  return (
    <svg className="availability-icon" viewBox="0 0 24 24" aria-hidden="true">
      {availability === 'open' ? <path d="m5 13 4 4L19 7" /> : null}
      {availability === 'closingSoon' ? (
        <>
          <path d="M12 7v6" />
          <circle cx="12" cy="17" r="1" fill="currentColor" />
        </>
      ) : null}
      {availability === 'closed' ? <path d="m6 6 12 12M18 6 6 18" /> : null}
      {availability === 'unavailable' ? (
        <>
          <path d="M9.2 9.4a2.9 2.9 0 1 1 3.8 2.8c-.8.3-1.3 1-1.3 1.8v.3" />
          <circle cx="12" cy="17.6" r="1" fill="currentColor" />
        </>
      ) : null}
    </svg>
  )
}

// Icon plus the status word, for list rows and saved centres.
export function AvailabilityLabel({
  availability,
  className,
}: {
  availability: Availability
  className?: string
}) {
  return (
    <span className={`availability-label availability-${availability}${className ? ` ${className}` : ''}`}>
      <AvailabilityIcon availability={availability} />
      {AVAILABILITY_LABELS[availability]}
    </span>
  )
}
