// The user's saved centres, shown in the saved centres panel.
// Favourites store only a centre id and a save time, so the status shown here comes from
// the current closure data, never from the saved document.
import type { CentreRecord } from '../../lib/centreData/models'
import type { Favourite } from '../favourites/favouriteService'
import { AvailabilityLabel } from './AvailabilityLabel'
import type { Availability } from './logic/availability'

export type FavouritesStripProps = {
  favourites: Favourite[]
  centresById: Map<string, CentreRecord>
  availabilityOf: (centre: CentreRecord) => Availability
  status: 'loading' | 'ready' | 'error'
  onRemove: (centre: CentreRecord) => void
  pendingId: string | null
  error: string | null
  onOpen: (centreId: string) => void
}

function FavouritesStrip({
  favourites,
  centresById,
  availabilityOf,
  status,
  onOpen,
  onRemove,
  pendingId,
  error,
}: FavouritesStripProps) {
  const resolved = favourites
    .map((favourite) => centresById.get(favourite.centreId))
    .filter((centre): centre is CentreRecord => centre !== undefined)

  return (
    <section className="favourites" aria-labelledby="favourites-title">
      <h2 id="favourites-title" className="search-subtitle">
        Favourite Locations
      </h2>

      {status === 'loading' ? (
        <p className="search-status" role="status">
          Loading saved locations...
        </p>
      ) : status === 'error' ? (
        <p className="search-error" role="status">
          Saved locations could not be loaded.
        </p>
      ) : resolved.length === 0 ? (
        <p className="search-note">No locations saved yet.</p>
      ) : (
        <ul className="favourites-list">
          {resolved.map((centre) => (
            <li key={centre.id} className="favourite-row">
              <button type="button" className="favourite-item" aria-label={`View Details for ${centre.name}`} onClick={() => onOpen(centre.id)}>
                <span className="favourite-summary">
                  <span className="favourite-name">{centre.name}</span>
                  {centre.source ? <span>CDC accepted</span> : <AvailabilityLabel
                    availability={availabilityOf(centre)}
                    className="favourite-status"
                  />}
                </span>
                <span className="favourite-action">View Details</span>
              </button>
              <button type="button" className="favourite-remove" aria-label={`Unfavourite ${centre.name}`}
                disabled={pendingId !== null} aria-busy={pendingId === centre.id} onClick={() => onRemove(centre)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" /></svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="search-error" role="alert">{error}</p>}
    </section>
  )
}

export default FavouritesStrip
