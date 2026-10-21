// The Search tab inside the App Shell, laid out as three bands.
// The top band holds the search box, the saved centres, and the filters. The middle band
// holds the compact map. The bottom band holds the independently scrollable centre list.
// All discovery state lives here so the map and the list always describe one set.
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CentreDataError,
  type CentreDataErrorKind,
  type DiscoveryData,
} from '../../lib/centreData/centreData'
import type { CentreRecord } from '../../lib/centreData/models'
import { getCentreData } from '../../lib/centreData/provider'
import { todayIso } from '../../lib/dates'
import { auth } from '../../lib/firebase'
import {
  addFavourite,
  listFavourites,
  removeFavourite,
  type Favourite,
} from '../favourites/favouriteService'
import CentreDetailsHost from './centreDetails/CentreDetailsHost'
import { openCentreDetails } from './centreDetails/openCentreDetails'
import CentreList from './CentreList'
import CentreMap from './CentreMap'
import ClosedCentreWarning from './ClosedCentreWarning'
import { openDirections } from './directions'
import FavouritesStrip from './FavouritesStrip'
import { formatDistance } from './format'
import LocationBar from './LocationBar'
import { cachedDeviceLocation, hasRequestedDeviceLocation, requestDeviceLocation } from './locationSession'
import { openAlternatives } from './logic/alternatives'
import { availabilityOn, CLOSING_SOON_WINDOW_DAYS, type Availability } from './logic/availability'
import { distanceMeters, withinRadius, type Coordinates } from './logic/distance'
import { applyFilters } from './logic/filters'
import { matchesSearch } from './logic/search'
import { sortCentres, type SortOrder } from './logic/sort'
import { nextSuggestion } from './logic/suggestion'
import { suggestCentres } from './logic/suggestions'
import { resolveManualLocation } from './manualLocation'
import {
  currentRadiusMeters,
  MAX_RADIUS_METERS,
  RADIUS_STEP_METERS,
  rememberRadiusMeters,
} from './searchPreferences'
import './search.css'

type LoadStatus = 'loading' | 'ready' | 'error'

const ERROR_TEXT: Record<CentreDataErrorKind, string> = {
  unavailable: 'Centres could not be loaded because the data service is unavailable.',
  rate_limited: 'Centres could not be loaded because the data service is rate limited.',
  invalid_data: 'Centres could not be loaded because the data service returned invalid data.',
}

function SearchScreen() {
  // The provider returns a stable module, so the screen reads it once. A retry bumps the
  // attempt counter, which re-runs the request effect below.
  const [centreData] = useState(getCentreData)
  const user = auth?.currentUser ?? null

  const [data, setData] = useState<DiscoveryData | null>(null)
  const [loadedAt, setLoadedAt] = useState<Date | null>(null)
  const [loadStatus, setLoadStatus] = useState<LoadStatus>('loading')
  const [errorKind, setErrorKind] = useState<CentreDataErrorKind | null>(null)
  const [attempt, setAttempt] = useState(0)

  const [searchLocation, setSearchLocation] = useState<Coordinates | null>(() => cachedDeviceLocation())
  const [locationLabel, setLocationLabel] = useState<string | null>(() =>
    cachedDeviceLocation() ? 'your device location' : null,
  )
  // The location panel is controlled so the empty state can open it.
  const [locationOpen, setLocationOpen] = useState(false)
  const [locating, setLocating] = useState(
    () => !cachedDeviceLocation() && !hasRequestedDeviceLocation(),
  )
  const [locationMessage, setLocationMessage] = useState<string | null>(null)
  const [manualEntry, setManualEntry] = useState('')

  const [searchText, setSearchText] = useState('')
  // The radius survives a remount, so widening it and then switching tabs keeps it.
  const [radius, setRadius] = useState(() => currentRadiusMeters())
  const [sortOrder, setSortOrder] = useState<SortOrder>('distance')
  const [selectedDate, setSelectedDate] = useState(() => todayIso())
  const [includeClosed, setIncludeClosed] = useState(false)
  const [availabilityFilter, setAvailabilityFilter] = useState<'any' | Availability>('any')

  const [selectedCentreId, setSelectedCentreId] = useState<string | null>(null)
  const [suggestedCentreId, setSuggestedCentreId] = useState<string | null>(null)
  const [shownSuggestions, setShownSuggestions] = useState<string[]>([])
  const [suggestionMessage, setSuggestionMessage] = useState<string | null>(null)
  const [directionsMessage, setDirectionsMessage] = useState<string | null>(null)
  const [warningCentreId, setWarningCentreId] = useState<string | null>(null)

  const [favourites, setFavourites] = useState<Favourite[]>([])
  const [favouritesStatus, setFavouritesStatus] = useState<LoadStatus>(() =>
    auth?.currentUser ? 'loading' : 'ready',
  )
  const [favouritePendingId, setFavouritePendingId] = useState<string | null>(null)
  const [favouriteError, setFavouriteError] = useState<string | null>(null)

  // One discovery read per attempt. A superseded or unmounted request is aborted, and the
  // result is applied only when the request is still the current one.
  useEffect(() => {
    const controller = new AbortController()

    centreData
      .fetchDiscoveryData(controller.signal)
      .then((discovery) => {
        if (controller.signal.aborted) return
        setData(discovery)
        setLoadedAt(new Date())
        setLoadStatus('ready')
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setErrorKind(error instanceof CentreDataError ? error.kind : 'unavailable')
        setLoadStatus('error')
      })

    return () => controller.abort()
  }, [centreData, attempt])

  // Ask for device location once per signed in session. Returning to this tab does not ask
  // again, because the session keeps the flag and the last known point.
  useEffect(() => {
    if (cachedDeviceLocation() || hasRequestedDeviceLocation()) return

    void requestDeviceLocation().then((location) => {
      setLocating(false)
      if (location) {
        setSearchLocation(location)
        setLocationLabel('your device location')
        return
      }
      setLocationMessage('Device location is unavailable. Enter a postal code or area instead.')
    })
  }, [])

  // Load saved centre ids for the top band. The status shown next to each one comes from
  // the closure data, never from the saved document itself.
  useEffect(() => {
    if (!user) return

    let active = true
    listFavourites(user)
      .then((rows) => {
        if (!active) return
        setFavourites([...rows].sort((a, b) => b.savedAt.toMillis() - a.savedAt.toMillis()))
        setFavouritesStatus('ready')
      })
      .catch(() => {
        if (active) setFavouritesStatus('error')
      })

    return () => {
      active = false
    }
  }, [user])

  const centresById = useMemo(
    () => new Map((data?.centres ?? []).map((centre) => [centre.id, centre])),
    [data],
  )

  const favouriteIds = useMemo(
    () => new Set(favourites.map((favourite) => favourite.centreId)),
    [favourites],
  )

  const closuresByCentreId = useMemo(
    () => data?.closuresByCentreId ?? new Map<string, never>(),
    [data],
  )

  // Staleness compares the publisher update time with the moment the data was loaded.
  // That moment is captured when the request completes, not during render.
  const availabilityById = useMemo(() => {
    const map = new Map<string, Availability>()
    if (!data || !loadedAt) return map

    for (const centre of data.centres) {
      map.set(
        centre.id,
        availabilityOn({
          closure: data.closuresByCentreId.get(centre.id),
          source: data.centresSource,
          selectedDate,
          now: loadedAt,
          closingSoonDays: CLOSING_SOON_WINDOW_DAYS,
        }),
      )
    }

    return map
  }, [data, loadedAt, selectedDate])

  const availabilityOf = useCallback(
    (centre: CentreRecord): Availability => availabilityById.get(centre.id) ?? 'unavailable',
    [availabilityById],
  )

  // The centres within the current radius. Search text and filters apply after this, so
  // open alternatives and suggestions use the radius rather than the narrowed list.
  const inRadius = useMemo(() => {
    if (!data || !searchLocation) return []

    return withinRadius(data.centres, searchLocation, radius)
  }, [data, searchLocation, radius])

  const results = useMemo(() => {
    if (!searchLocation || inRadius.length === 0) return []

    const matched = inRadius.filter((centre) => matchesSearch(centre, searchText))
    const filtered = applyFilters(
      matched,
      { availability: availabilityFilter === 'any' ? undefined : availabilityFilter },
      availabilityOf,
    )
    const kept = includeClosed
      ? filtered
      : filtered.filter((centre) => availabilityOf(centre) !== 'closed')

    // Ordered strictly by the chosen sort key, as the requirements ask.
    return sortCentres(kept, sortOrder, searchLocation)
  }, [
    inRadius,
    searchLocation,
    searchText,
    availabilityFilter,
    availabilityOf,
    includeClosed,
    sortOrder,
  ])

  // Suggestions use every loaded centre, so they work before a search location is set.
  // Closed centres are left out unless the toggle is on, so a choice is always a centre
  // the list can show once the radius covers it.
  const suggestionPool = useMemo(() => {
    const centres = data?.centres ?? []

    return includeClosed ? centres : centres.filter((centre) => availabilityOf(centre) !== 'closed')
  }, [data, includeClosed, availabilityOf])

  const suggestions = useMemo(
    () => suggestCentres(suggestionPool, searchText, searchLocation),
    [suggestionPool, searchText, searchLocation],
  )

  // Choosing a suggestion narrows the box to that centre and marks it on the map.
  function handleSelectSuggestion(centre: CentreRecord) {
    setSearchText(centre.name)
    setSelectedCentreId(centre.id)
  }

  // Retry re-issues the same single request. The request effect owns the outcome, so the
  // screen only resets the visible status and asks for another attempt.
  function retryDiscovery() {
    setLoadStatus('loading')
    setErrorKind(null)
    setAttempt((value) => value + 1)
  }

  function handleUseDeviceLocation() {
    setLocating(true)
    setLocationMessage(null)

    void requestDeviceLocation().then((location) => {
      setLocating(false)
      if (!location) {
        setLocationMessage('Device location is unavailable. Enter a postal code or area instead.')
        return
      }
      setSearchLocation(location)
      setLocationLabel('your device location')
    })
  }

  // Resolve a manual entry against the fetched centres. A failed entry leaves the current
  // search location unchanged and explains why it could not be used.
  function handleManualSubmit() {
    if (!data) {
      setLocationMessage('Centre data is still loading. Try again in a moment.')
      return
    }

    const result = resolveManualLocation(manualEntry, data.centres)

    if (!result.ok) {
      setLocationMessage(
        result.reason === 'invalid_postal'
          ? 'Enter a 6 digit Singapore postal code, or an area name.'
          : 'That location could not be resolved. Your search location did not change.',
      )
      return
    }

    setSearchLocation({ latitude: result.location.latitude, longitude: result.location.longitude })
    setLocationLabel(manualEntry.trim())
    setLocationMessage(
      result.matches > 1 ? `Matched ${result.matches} centres near ${manualEntry.trim()}.` : null,
    )
  }

  // One step up, never past the maximum. The choice is remembered for the session.
  function increaseRadius() {
    const next = Math.min(MAX_RADIUS_METERS, radius + RADIUS_STEP_METERS)
    rememberRadiusMeters(next)
    setRadius(next)
  }

  // Suggest one centre that is open on the selected date and not shown yet.
  // When the sequence runs out the message says so and the sequence can restart.
  function handleSuggest() {
    if (!searchLocation || !data) return

    const choice = nextSuggestion(
      data.centres,
      searchLocation,
      radius,
      availabilityOf,
      new Set(shownSuggestions),
    )

    if (!choice) {
      setSuggestedCentreId(null)
      setSuggestionMessage(
        shownSuggestions.length === 0
          ? 'No open centre is available to suggest within the current search radius.'
          : 'No further open centre is available to suggest. Start the suggestion again.',
      )
      return
    }

    setShownSuggestions((shown) => [...shown, choice.id])
    setSuggestedCentreId(choice.id)
    setSelectedCentreId(choice.id)
    setSuggestionMessage(null)
  }

  function restartSuggestions() {
    setShownSuggestions([])
    setSuggestedCentreId(null)
    setSuggestionMessage(null)
  }

  // Hand off navigation. A centre closed on the selected date is warned about first, and
  // the user may still continue. Nothing here blocks directions.
  function launchDirections(centre: CentreRecord) {
    const outcome = openDirections(centre)

    if (outcome === 'unavailable') {
      setDirectionsMessage(
        `Directions are unavailable for ${centre.name} because it has no coordinates.`,
      )
      return
    }
    if (outcome === 'blocked') {
      setDirectionsMessage(
        `The map could not be opened. ${centre.address ?? centre.name} can be searched elsewhere.`,
      )
      return
    }

    setDirectionsMessage(null)
  }

  function requestDirections(centre: CentreRecord) {
    if (availabilityOf(centre) === 'closed') {
      setWarningCentreId(centre.id)
      return
    }

    launchDirections(centre)
  }

  // Save or remove a centre. A failed write reports the error and leaves the stored
  // favourites and the strip unchanged.
  async function toggleFavourite(centre: CentreRecord) {
    if (!user) {
      setFavouriteError('Sign in to save centres.')
      return
    }

    const exists = favouriteIds.has(centre.id)
    setFavouritePendingId(centre.id)
    setFavouriteError(null)

    try {
      if (exists) await removeFavourite(user, centre.id)
      else await addFavourite(user, centre.id)

      const rows = await listFavourites(user)
      setFavourites([...rows].sort((a, b) => b.savedAt.toMillis() - a.savedAt.toMillis()))
    } catch {
      setFavouriteError(
        exists
          ? 'This centre could not be removed from saved centres.'
          : 'This centre could not be saved. Try again.',
      )
    } finally {
      setFavouritePendingId(null)
    }
  }

  const warningCentre = warningCentreId ? centresById.get(warningCentreId) : undefined
  const suggestedCentre = suggestedCentreId ? centresById.get(suggestedCentreId) : undefined
  const atMaximumRadius = radius >= MAX_RADIUS_METERS

  function bottomBand() {
    if (loadStatus === 'error') {
      return (
        <div className="search-status-block">
          <p className="search-error" role="status">
            {ERROR_TEXT[errorKind ?? 'unavailable']}
          </p>
          <button type="button" className="search-button" onClick={retryDiscovery}>
            Try again
          </button>
        </div>
      )
    }

    if (loadStatus === 'loading') {
      return (
        <p className="search-status" role="status">
          Loading hawker centres...
        </p>
      )
    }

    if (!searchLocation) {
      return (
        <div className="search-empty">
          <svg className="search-empty-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          <h2 className="search-empty-title">Find a hawker centre near you</h2>
          <p className="search-note">
            Set a search location, or use your device location, to see centres on the map
            and in this list.
          </p>
          <button
            type="button"
            className="search-button"
            onClick={() => setLocationOpen(true)}
          >
            Set search location
          </button>
        </div>
      )
    }

    if (results.length === 0) {
      return (
        <div className="search-status-block">
          <p className="search-note" role="status">
            No hawker centres match these criteria.
          </p>
          {atMaximumRadius ? (
            <p className="search-note">
              The search radius is already at its maximum of {MAX_RADIUS_METERS / 1000} km.
            </p>
          ) : (
            <button type="button" className="search-button" onClick={increaseRadius}>
              Increase the search radius to {(radius + RADIUS_STEP_METERS) / 1000} km
            </button>
          )}
        </div>
      )
    }

    return (
      <CentreList
        centres={results}
        origin={searchLocation}
        availabilityOf={availabilityOf}
        selectedCentreId={selectedCentreId}
        onSelect={setSelectedCentreId}
        onOpen={openCentreDetails}
      />
    )
  }

  return (
    <main className="search-screen">
      <h1 className="sr-only">Search hawker centres</h1>
      {/* One surface holds the controls, the map, and the results, and the whole screen
          scrolls as a single page, so a swipe moves all three together. */}
      <section className="search-surface" aria-label="Search and results">
        <div className="search-top-band">
        <LocationBar
          searchText={searchText}
          onSearchTextChange={setSearchText}
          suggestions={suggestions}
          onSelectSuggestion={handleSelectSuggestion}
          locationLabel={locationLabel}
          manualEntry={manualEntry}
          onManualEntryChange={setManualEntry}
          onManualSubmit={handleManualSubmit}
          onUseDeviceLocation={handleUseDeviceLocation}
          locationOpen={locationOpen}
          onLocationOpenChange={setLocationOpen}
          locating={locating}
          message={locationMessage}
        />

        {data ? (
          <FavouritesStrip
            favourites={favourites}
            centresById={centresById}
            availabilityOf={availabilityOf}
            status={favouritesStatus}
            onOpen={openCentreDetails}
          />
        ) : null}

      <div className="search-controls">
        <details className="search-disclosure">
          <summary>Filters and date</summary>

          <label className="search-field" htmlFor="search-date">
            Date
            <input
              id="search-date"
              className="search-input"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value || todayIso())}
            />
          </label>

          <label className="search-field" htmlFor="search-sort">
            Sort by
            <select
              id="search-sort"
              className="search-input"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value as SortOrder)}
            >
              <option value="distance">Distance</option>
              <option value="name">Centre name</option>
              <option value="stalls">Number of stalls</option>
            </select>
          </label>

          <label className="search-field" htmlFor="search-availability">
            Availability
            <select
              id="search-availability"
              className="search-input"
              value={availabilityFilter}
              onChange={(event) =>
                setAvailabilityFilter(event.target.value as 'any' | Availability)
              }
            >
              <option value="any">Any</option>
              <option value="open">Open</option>
              <option value="closingSoon">Closing soon</option>
              <option value="closed">Closed</option>
              <option value="unavailable">Closure data unavailable</option>
            </select>
          </label>

          <label className="search-checkbox">
            <input
              type="checkbox"
              checked={includeClosed}
              onChange={(event) => setIncludeClosed(event.target.checked)}
            />
            Include centres closed on this date
          </label>

          <p className="search-note">
            The dataset does not provide a healthier options field, so that filter is not
            offered.
          </p>
        </details>

        <button
          type="button"
          className="search-button search-button-quiet"
          onClick={handleSuggest}
          disabled={!searchLocation || !data}
        >
          Suggest a centre
        </button>
      </div>

      {suggestedCentre ? (
        <div className="search-suggestion" role="status">
          <p>
            Suggested {suggestedCentre.name}
            {searchLocation
              ? `, ${formatDistance(distanceMeters(searchLocation, suggestedCentre))} away`
              : ''}
            .
          </p>
          <div className="search-suggestion-actions">
            <button
              type="button"
              className="search-button"
              onClick={() => openCentreDetails(suggestedCentre.id)}
            >
              View this centre
            </button>
            <button type="button" className="search-button search-button-quiet" onClick={handleSuggest}>
              Another suggestion
            </button>
          </div>
        </div>
      ) : null}

      {suggestionMessage ? (
        <div className="search-suggestion" role="status">
          <p>{suggestionMessage}</p>
          {shownSuggestions.length > 0 ? (
            <button
              type="button"
              className="search-button search-button-quiet"
              onClick={restartSuggestions}
            >
              Start the suggestion again
            </button>
          ) : null}
        </div>
      ) : null}

      {directionsMessage ? (
        <p className="search-error" role="status">
          {directionsMessage}
        </p>
      ) : null}
        </div>

        {searchLocation ? (
          <CentreMap
            centres={results}
            origin={searchLocation}
            selectedCentreId={selectedCentreId}
            onSelect={setSelectedCentreId}
          />
        ) : (
          // A quiet placeholder keeps the map band in the layout before a location is set.
          // The instructions and the action live in the empty state below.
          <div className="search-map-band search-map-placeholder" aria-hidden="true">
            <svg className="search-map-placeholder-icon" viewBox="0 0 24 24">
              <path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
          </div>
        )}

        <div className="search-bottom">{bottomBand()}</div>
      </section>

      {warningCentre ? (
        <ClosedCentreWarning
          centre={warningCentre}
          selectedDate={selectedDate}
          alternatives={searchLocation ? openAlternatives(warningCentre, inRadius, availabilityOf) : []}
          availabilityOf={availabilityOf}
          onContinue={() => {
            launchDirections(warningCentre)
            setWarningCentreId(null)
          }}
          onSelectAlternative={(alternative) => {
            setWarningCentreId(null)
            openCentreDetails(alternative.id)
          }}
          onCancel={() => setWarningCentreId(null)}
        />
      ) : null}

      <CentreDetailsHost
        centresById={centresById}
        closuresByCentreId={closuresByCentreId}
        centresSource={
          data?.centresSource ?? {
            datasetId: '',
            url: 'https://data.gov.sg',
            lastUpdatedAt: '',
            fetchedAt: '',
          }
        }
        selectedDate={selectedDate}
        searchLocation={searchLocation}
        availabilityOf={availabilityOf}
        favouriteIds={favouriteIds}
        favouritePendingId={favouritePendingId}
        favouriteError={favouriteError}
        onToggleFavourite={(centre) => void toggleFavourite(centre)}
        onDirections={requestDirections}
      />
    </main>
  )
}

export default SearchScreen
