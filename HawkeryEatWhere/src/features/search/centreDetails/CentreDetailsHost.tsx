// Renders the shared Centre Details Screen whenever a centre id is open.
// Resolution uses the discovery data the hosting screen already loaded, so opening the
// details dialog costs no extra request. An identifier that is not in that data shows a
// could not open message and lets the user return to the results underneath.
import { useEffect, useRef } from 'react'
import type { CentreRecord, ClosureRecord, DatasetSource } from '../../../lib/centreData/models'
import type { Availability } from '../logic/availability'
import type { Coordinates } from '../logic/distance'
import CentreDetailsScreen from './CentreDetailsScreen'
import { closeCentreDetails, useOpenCentreId } from './openCentreDetails'
import './centreDetails.css'

export type CentreDetailsHostProps = {
  centresById: Map<string, CentreRecord>
  closuresByCentreId: Map<string, ClosureRecord>
  centresSource: DatasetSource
  selectedDate: string
  searchLocation: Coordinates | null
  availabilityOf: (centre: CentreRecord) => Availability
  favouriteIds: ReadonlySet<string>
  favouritePendingId: string | null
  favouriteError: string | null
  onToggleFavourite: (centre: CentreRecord) => void
  onDirections: (centre: CentreRecord) => void
}

function CentreDetailsHost({
  centresById,
  closuresByCentreId,
  centresSource,
  selectedDate,
  searchLocation,
  availabilityOf,
  favouriteIds,
  favouritePendingId,
  favouriteError,
  onToggleFavourite,
  onDirections,
}: CentreDetailsHostProps) {
  const centreId = useOpenCentreId()
  const dialogRef = useRef<HTMLDivElement | null>(null)

  // Move focus into the dialog and let Escape close it, so the modal can be dismissed from
  // the keyboard as well as through the back control.
  useEffect(() => {
    if (!centreId) return

    dialogRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCentreDetails()
    }

    document.addEventListener('keydown', onKeyDown)

    return () => document.removeEventListener('keydown', onKeyDown)
  }, [centreId])

  if (!centreId) return null

  const centre = centresById.get(centreId)

  return (
    <div
      ref={dialogRef}
      className="search-overlay search-details-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Centre details"
      tabIndex={-1}
    >
      {centre ? (
        <CentreDetailsScreen
          centre={centre}
          closure={closuresByCentreId.get(centre.id)}
          availability={availabilityOf(centre)}
          source={centre.source ?? centresSource}
          selectedDate={selectedDate}
          searchLocation={searchLocation}
          isFavourite={favouriteIds.has(centre.id)}
          favouritePending={favouritePendingId === centre.id}
          favouriteError={favouriteError}
          onBack={closeCentreDetails}
          onDirections={() => onDirections(centre)}
          onToggleFavourite={() => onToggleFavourite(centre)}
        />
      ) : (
        <section className="centre-details modal-panel">
          <h2 className="search-title">Centre details could not be opened</h2>
          <p className="search-note">
            This centre is no longer in the current data. Try again in a moment.
          </p>
          <button type="button" className="search-button" onClick={closeCentreDetails}>
            Back to results
          </button>
        </section>
      )}
    </div>
  )
}

export default CentreDetailsHost
