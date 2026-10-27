// The scrollable centre list in the bottom band.
// Selecting an entry highlights it on the map. Activating details opens the shared
// Centre Details Screen. Status is shown as a word, so colour is never the only cue.
import { useRef, useState } from 'react'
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
  const [navigation, setNavigation] = useState({ centres, page: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  const page = navigation.centres === centres ? navigation.page : 0
  const pageSize = 40
  const first = page * pageSize
  function changePage(next: number) {
    setNavigation({ centres, page: next })
    const panel = containerRef.current?.closest('.search-bottom')
    if (panel) panel.scrollTop = 0
  }
  if (centres.length === 0) return null

  return (
    <div className="search-results" ref={containerRef}>
      {centres.length > pageSize ? <nav className="search-results-pages" aria-label="Nearby result pages">
        <button type="button" disabled={page === 0} onClick={() => changePage(page - 1)}>Previous</button>
        <span>{first + 1}–{Math.min(first + pageSize, centres.length)} of {centres.length}</span>
        <button type="button" disabled={first + pageSize >= centres.length} onClick={() => changePage(page + 1)}>Next</button>
      </nav> : null}
    <ul className="search-list" aria-label={centres.some((centre) => centre.source) ? "Nearby locations" : "Nearby hawker centres"}>
      {centres.slice(first, first + pageSize).map((centre) => {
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
              {centre.source ? <span className="centre-row-status search-location-tags">
                <span>CDC accepted</span>
                {centre.budgetMeal ? <span>Budget meals</span> : null}
              </span> : <AvailabilityLabel availability={availability} className="centre-row-status" />}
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
    </div>
  )
}

export default CentreList
