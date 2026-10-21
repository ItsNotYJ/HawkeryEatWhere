// The shared Centre Details Screen for one centre.
// Search owns and builds it, and Home opens the same screen through the shared seam.
// Optional fields that the dataset does not provide are omitted rather than filled in.
import type { CentreRecord, ClosureRecord, DatasetSource } from '../../../lib/centreData/models'
import { AvailabilityIcon } from '../AvailabilityLabel'
import { AVAILABILITY_LABELS, formatDistance } from '../format'
import type { Availability } from '../logic/availability'
import { distanceMeters, type Coordinates } from '../logic/distance'
import './centreDetails.css'

export type CentreDetailsProps = {
  centre: CentreRecord
  // Undefined means no closure record was matched, which is unknown, not open.
  closure: ClosureRecord | undefined
  availability: Availability
  source: DatasetSource
  selectedDate: string
  searchLocation: Coordinates | null
  isFavourite: boolean
  favouritePending: boolean
  favouriteError: string | null
  onBack: () => void
  onDirections: () => void
  onToggleFavourite: () => void
}

// One closure period as a sentence the user can check before travelling.
function periodText(startDate: string | null, endDate: string | null): string {
  if (startDate && endDate) return `${startDate} to ${endDate}`
  if (startDate) return `From ${startDate}, end date not confirmed`
  if (endDate) return `Until ${endDate}, start date not confirmed`
  return 'Dates not confirmed'
}

function CentreDetailsScreen({
  centre,
  closure,
  availability,
  source,
  selectedDate,
  searchLocation,
  isFavourite,
  favouritePending,
  favouriteError,
  onBack,
  onDirections,
  onToggleFavourite,
}: CentreDetailsProps) {
  const status = AVAILABILITY_LABELS[availability]
  const hasCoordinates = Number.isFinite(centre.latitude) && Number.isFinite(centre.longitude)
  const distance =
    searchLocation && hasCoordinates ? formatDistance(distanceMeters(searchLocation, centre)) : null

  return (
    <section className="centre-details modal-panel" aria-labelledby="centre-details-title">
      <button type="button" className="search-button search-button-quiet" onClick={onBack}>
        Back to results
      </button>

      {centre.photoUrl ? (
        <img
          className="centre-details-photo"
          src={centre.photoUrl}
          alt={`${centre.name} hawker centre`}
        />
      ) : null}

      <h2 id="centre-details-title" className="search-title">
        {centre.name}
      </h2>

      <p className={`availability availability-${availability}`}>
        <AvailabilityIcon availability={availability} />
        {status} on {selectedDate}
      </p>

      <dl className="centre-details-list">
        {centre.address ? (
          <>
            <dt>Address</dt>
            <dd>{centre.address}</dd>
          </>
        ) : null}
        <dt>Centre type</dt>
        <dd>{centre.centreType}</dd>
        {centre.stallCount !== null ? (
          <>
            <dt>Stalls</dt>
            <dd>{centre.stallCount}</dd>
          </>
        ) : null}
        {distance ? (
          <>
            <dt>Distance</dt>
            <dd>{distance} from your search location</dd>
          </>
        ) : null}
      </dl>

      <h3 className="search-subtitle">Scheduled closures</h3>
      {closure && closure.periods.length > 0 ? (
        <ul className="centre-details-periods">
          {closure.periods.map((period) => (
            <li key={period.id}>
              <strong>{period.reason === 'cleaning' ? 'Cleaning' : 'Other works'}</strong>.{' '}
              {periodText(period.startDate, period.endDate)}
              {period.remarks ? `. ${period.remarks}` : ''}
            </li>
          ))}
        </ul>
      ) : (
        <p className="search-note">
          No scheduled closure is recorded for this centre. The publisher does not list one.
        </p>
      )}
      {closure?.hasUnconfirmedDates ? (
        <p className="search-note">
          The publisher has not confirmed every date for this centre.
        </p>
      ) : null}

      <p className="search-note">
        Data source:{' '}
        <a href={source.url} target="_blank" rel="noreferrer">
          data.gov.sg
        </a>
        . Publisher last updated {source.lastUpdatedAt.slice(0, 10)}.
      </p>

      <div className="centre-details-actions">
        <button type="button" className="search-button" onClick={onDirections}>
          Directions
        </button>
        <button
          type="button"
          className="search-button search-button-quiet"
          onClick={onToggleFavourite}
          disabled={favouritePending}
          aria-pressed={isFavourite}
        >
          {favouritePending
            ? 'Saving...'
            : isFavourite
              ? 'Remove from saved centres'
              : 'Save this centre'}
        </button>
      </div>

      {favouriteError ? (
        <p className="search-error" role="status">
          {favouriteError}
        </p>
      ) : null}
    </section>
  )
}

export default CentreDetailsScreen
