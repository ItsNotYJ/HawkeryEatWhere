import { isRouteLocation } from '../../../lib/routing'
// The shared Centre Details Screen for one centre.
// Search owns and builds it, and Home opens the same screen through the shared seam.
// Optional fields that the dataset does not provide are omitted rather than filled in.
import { useEffect, useRef, useState } from 'react'
import type { CentreRecord, ClosureRecord, DatasetSource } from '../../../lib/centreData/models'
import ClosureNotice from '../ClosureNotice'
import { formatDistance } from '../format'
import type { Availability } from '../logic/availability'
import { distanceMeters, type Coordinates } from '../logic/distance'
import SourceAttributionScreen from './SourceAttributionScreen'
import './centreDetails.css'
import cdcIdentifier from './assets/cdc-identifier.png'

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
  const [attributionOpen, setAttributionOpen] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const expiry = Date.parse(centre.source?.fetchedAt ?? '') + 86400000
    if (!Number.isFinite(expiry) || expiry <= now) return
    const timer = window.setTimeout(() => setNow(Date.now()), expiry - now)
    return () => window.clearTimeout(timer)
  }, [centre.source?.fetchedAt, now])
  const attributionLink = useRef<HTMLButtonElement>(null)
  const attributionVisited = useRef(false)
  useEffect(() => {
    if (attributionOpen) attributionVisited.current = true
    else if (attributionVisited.current) attributionLink.current?.focus()
  }, [attributionOpen])
  const cdcListed = centre.source?.url === 'https://www.gowhere.gov.sg/cdcvouchers' && centre.centreType !== 'hawker centre' && now - Date.parse(centre.source.fetchedAt) < 86400000 && Date.parse(centre.source.fetchedAt) <= now + 60000
  const canRoute = isRouteLocation({ latitude: centre.latitude, longitude: centre.longitude })
  const hasCoordinates = Number.isFinite(centre.latitude) && Number.isFinite(centre.longitude)
  const distance =
    searchLocation && hasCoordinates ? formatDistance(distanceMeters(searchLocation, centre)) : null

  if (attributionOpen) return <SourceAttributionScreen source={source} isGoWhere={Boolean(centre.source)} onBack={() => setAttributionOpen(false)} />

  return (
    <section className="centre-details modal-panel" aria-labelledby="centre-details-title">
      <header className="centre-details-toolbar">
        <button type="button" className="centre-details-icon" aria-label="Back to results" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
        </button>
        <span>Location details</span>
        <button type="button" className="centre-details-icon" aria-label={favouritePending ? 'Saving...' : isFavourite ? 'Remove from saved centres' : 'Save this centre'} aria-pressed={isFavourite} disabled={favouritePending} onClick={onToggleFavourite}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" /></svg>
        </button>
      </header>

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

      {centre.centreType === 'hawker centre' ? <ClosureNotice closure={closure} availability={availability} selectedDate={selectedDate} /> : <p className="centre-details-eligibility">{cdcListed ? 'Accepts CDC vouchers according to GoWhere.' : 'Current CDC acceptance information is unavailable.'}</p>}
      {cdcListed ? <img className="centre-details-cdc-badge" src={cdcIdentifier} alt="CDC vouchers accepted, listed by GoWhere" /> : null}
      {centre.budgetMeal ? <p className="centre-details-eligibility">Budget meals listed by GoWhere.</p> : null}

      <section className="centre-details-section" aria-labelledby="centre-visit-heading">
      <h3 id="centre-visit-heading" className="search-subtitle">Plan your visit</h3>

      <dl className="centre-details-list">
        {centre.address ? (
          <>
            <dt>Address</dt>
            <dd>{centre.address}</dd>
          </>
        ) : null}
        <dt>{centre.source ? 'Location type' : 'Centre type'}</dt>
        <dd>{centre.centreType.charAt(0).toUpperCase() + centre.centreType.slice(1).toLowerCase()}</dd>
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
      <p className="search-note">Please check your local maps for the most up-to-date opening hours before visiting.</p>
      </section>

      {centre.centreType === 'hawker centre' && closure?.periods.some(period => period.startDate || period.endDate) ? <section className="centre-details-section" aria-label="Scheduled closures">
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

      </section> : null}

      <footer className="centre-details-source">
      <p className="search-note">Last retrieved {source.fetchedAt.slice(0, 10)}.</p>
      <button ref={attributionLink} type="button" className="search-attribution-link" onClick={() => setAttributionOpen(true)}>
        Data sources and attribution
      </button>
      </footer>

      <div className="centre-details-actions">
        <button type="button" className="search-button" disabled={!canRoute} onClick={onDirections}>
          Directions
        </button>
      </div>

      {!canRoute ? <p className="search-error" role="status">Directions are unavailable because this location has no usable Singapore coordinates. The address remains available above.</p> : null}

      {favouriteError ? (
        <p className="search-error" role="status">
          {favouriteError}
        </p>
      ) : null}
    </section>
  )
}

export default CentreDetailsScreen
