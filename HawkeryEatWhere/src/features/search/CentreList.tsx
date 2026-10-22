// The scrollable centre list in the bottom band.
// Selecting an entry highlights it on the map. Activating details opens the shared
// Centre Details Screen. Status is shown as a word, so colour is never the only cue.
import type { CentreRecord } from '../../lib/centreData/models'
import { AvailabilityLabel } from './AvailabilityLabel'
import { formatDistance } from './format'
import type { Availability } from './logic/availability'
import { distanceMeters, type Coordinates } from './logic/distance'

export type CentreListProps = {
  centres: CentreRecord[]
  origin: Coordinates
  availabilityOf: (centre: CentreRecord) => Availability
  selectedCentreId: string | null
  onSelect: (centreId: string) => void
  onOpen: (centreId: string) => void
}

function CentreList({
  centres,
  origin,
  availabilityOf,
  selectedCentreId,
  onSelect,
  onOpen,
}: CentreListProps) {
  if (centres.length === 0) return null

  return (
    <ul className="search-list" aria-label="Nearby hawker centres">
      {centres.map((centre) => {
        const availability = availabilityOf(centre)
        const selected = centre.id === selectedCentreId

        return (
          <li key={centre.id} className="search-list-item">
            <button
              type="button"
              className={`centre-row${selected ? ' is-selected' : ''}`}
              aria-current={selected ? 'true' : undefined}
              onClick={() => onSelect(centre.id)}
            >
              <span className="centre-row-name">{centre.name}</span>
              <AvailabilityLabel availability={availability} className="centre-row-status" />
              <span className="centre-row-distance">
                {formatDistance(distanceMeters(origin, centre))} away
              </span>
            </button>
            <button
              type="button"
              className="centre-row-details"
              onClick={() => onOpen(centre.id)}
            >
              View Details<span className="sr-only"> for {centre.name}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default CentreList
