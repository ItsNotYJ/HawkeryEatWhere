// Warns before handoff when the chosen centre is closed on the selected date.
// The warning never blocks the user. It names the centre, offers open alternatives
// ordered by distance, and requires an explicit choice before the map service opens.
import type { CentreRecord } from '../../lib/centreData/models'
import { AVAILABILITY_LABELS, formatDistance } from './format'
import type { Availability } from './logic/availability'
import { distanceMeters } from './logic/distance'

export type ClosedCentreWarningProps = {
  centre: CentreRecord
  selectedDate: string
  alternatives?: CentreRecord[]
  availabilityOf: (centre: CentreRecord) => Availability
  onContinue: () => void
  onSelectAlternative: (centre: CentreRecord) => void
  onCancel: () => void
}

function ClosedCentreWarning({
  centre,
  selectedDate,
  alternatives,
  availabilityOf,
  onContinue,
  onSelectAlternative,
  onCancel,
}: ClosedCentreWarningProps) {
  return (
    <div className="search-overlay" role="dialog" aria-modal="true" aria-labelledby="closed-warning-title">
      <section className="closed-warning modal-panel">
        <h2 id="closed-warning-title" className="search-title">
          {centre.name} is closed on {selectedDate}
        </h2>
        <p className="search-note">
          Directions are still available, but the centre is recorded as closed on that day.
        </p>

        {alternatives && <>
        <h3 className="search-subtitle">Open alternatives nearby</h3>
        {alternatives.length === 0 ? (
          <p className="search-note">
            No open alternative is available within the current search radius.
          </p>
        ) : (
          <ul className="closed-warning-list">
            {alternatives.map((alternative) => {
              const label = AVAILABILITY_LABELS[availabilityOf(alternative)]

              return (
                <li key={alternative.id}>
                  <button
                    type="button"
                    className="search-button search-button-quiet"
                    onClick={() => onSelectAlternative(alternative)}
                  >
                    {alternative.name}. {label}. {formatDistance(distanceMeters(centre, alternative))} away
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        </>}

        <div className="closed-warning-actions">
          <button type="button" className="search-button" onClick={onContinue}>
            Continue to directions anyway
          </button>
          <button type="button" className="search-button search-button-quiet" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </section>
    </div>
  )
}

export default ClosedCentreWarning
