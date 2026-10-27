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
  onOpen: (centreId: string) => void
}

function FavouritesStrip({
  favourites,
  centresById,
  availabilityOf,
  status,
  onOpen,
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
            <li key={centre.id}>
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
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default FavouritesStrip
