// The Search tab keeps one discovery state for the map and the results panel.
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
import LocationBar from './LocationBar'
import { cachedDeviceLocation, requestDeviceLocation } from './locationSession'
import { openAlternatives } from './logic/alternatives'
import { availabilityOn, CLOSING_SOON_WINDOW_DAYS, type Availability } from './logic/availability'
import { withinRadius, type Coordinates } from './logic/distance'
import { matchesSearch } from './logic/search'
import { sortCentres } from './logic/sort'
import { nextSuggestion } from './logic/suggestion'
import { suggestCentres } from './logic/suggestions'
import { lookupPostalCode } from './postalLookup'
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

// MapTiler postal lookup for S570320, kept locally so the fallback does not need a request.
const DEFAULT_LOCATION: Coordinates = { latitude: 1.351981448354207, longitude: 103.8369969651103 }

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

  const [searchLocation, setSearchLocation] = useState<Coordinates>(() => cachedDeviceLocation() ?? DEFAULT_LOCATION)
  const [openPanel, setOpenPanel] = useState<'filters' | 'results' | 'saved' | null>(null)
  const [locationPrompt, setLocationPrompt] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locationMessage, setLocationMessage] = useState<string | null>(null)

  const [searchText, setSearchText] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [resolvedPostal, setResolvedPostal] = useState<string | null>(null)
  const [postalLookupPending, setPostalLookupPending] = useState(false)
  const [postalError, setPostalError] = useState<string | null>(null)
  // The radius survives a remount, so widening it and then switching tabs keeps it.
  const [radius, setRadius] = useState(() => currentRadiusMeters())
  const [selectedDate, setSelectedDate] = useState(() => todayIso())
  const [availabilityFilter, setAvailabilityFilter] = useState<'any' | 'open' | 'closed'>('any')

  const [selectedCentreId, setSelectedCentreId] = useState<string | null>(null)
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

  // Check permission on entry. Browser permission requests happen only after the prompt action.
  useEffect(() => {
    let active = true
    if (!navigator.permissions?.query) {
      if (!cachedDeviceLocation()) setLocationPrompt(true)
      return
    }
    void navigator.permissions.query({ name: 'geolocation' }).then((permission) => {
      if (!active) return
      if (permission.state === 'granted') handleUseDeviceLocation()
      else {
        setSearchLocation(DEFAULT_LOCATION)
        if (permission.state === 'prompt') setLocationPrompt(true)
        else setLocationMessage('Device location is unavailable. Search for a hawker centre instead.')
      }
    }).catch(() => {
      if (active) setLocationPrompt(true)
    })
    return () => { active = false }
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

  // A complete postal code sets the radius origin instead of filtering centre postcodes.
  useEffect(() => {
    const postal = /^S?(\d{6})$/i.exec(searchText.trim())?.[1]
    if (!postal || !data) {
      setResolvedPostal(null)
      setPostalLookupPending(false)
      setPostalError(null)
      return
    }

    const exactCentre = data.centres.find((centre) => centre.postalCode === postal)
    if (exactCentre) {
      setSearchLocation({ latitude: exactCentre.latitude, longitude: exactCentre.longitude })
      setResolvedPostal(postal)
      setPostalError(null)
      setPostalLookupPending(false)
      return
    }

    const controller = new AbortController()
    setPostalLookupPending(true)
    setPostalError(null)
    const timer = setTimeout(() => {
      void lookupPostalCode(postal, controller.signal).then((location) => {
        if (controller.signal.aborted) return
        setPostalLookupPending(false)
        if (!location) {
          setPostalError(`Postal code ${postal} could not be located. Try a centre name or area.`)
          return
        }
        setSearchLocation(location)
        setResolvedPostal(postal)
        setSelectedCentreId(null)
      }).catch(() => {
        if (controller.signal.aborted) return
        setPostalLookupPending(false)
        setPostalError('Postal lookup is unavailable. Check MapTiler access and try again.')
      })
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [searchText, data])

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

    const postal = /^S?(\d{6})$/i.exec(searchText.trim())?.[1]
    const matched = inRadius.filter((centre) => matchesSearch(centre, postal === resolvedPostal ? '' : searchText))
    const kept = matched.filter((centre) => {
      const availability = availabilityOf(centre)
      if (availabilityFilter === 'closed') return availability === 'closed'
      if (availabilityFilter === 'open') return availability === 'open' || availability === 'closingSoon'
      return availability !== 'closed'
    })

    return sortCentres(kept, 'distance', searchLocation)
  }, [
    inRadius,
    searchLocation,
    searchText,
    resolvedPostal,
    availabilityFilter,
    availabilityOf,
  ])

  // Suggestions use every loaded centre, so they work before a search location is set.
  // Closed centres are left out of recommendations.
  const suggestionPool = useMemo(() => {
    const centres = data?.centres ?? []

    return centres.filter((centre) => availabilityOf(centre) !== 'closed')
  }, [data, availabilityOf])

  const suggestions = useMemo(
    () => suggestCentres(suggestionPool, searchText, searchLocation),
    [suggestionPool, searchText, searchLocation],
  )

  // Choosing a suggestion narrows the box to that centre and marks it on the map.
  function handleSelectSuggestion(centre: CentreRecord) {
    setSuggestionsOpen(false)
    setOpenPanel(null)
    setSearchText(centre.name)
    setHasSearched(true)
    setSearchLocation({ latitude: centre.latitude, longitude: centre.longitude })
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
    setLocationPrompt(false)
    setLocating(true)
    setLocationMessage(null)

    void requestDeviceLocation().then((location) => {
      setLocating(false)
      if (!location) {
        setSearchLocation(DEFAULT_LOCATION)
        setLocationMessage('Device location is unavailable. Search for a hawker centre instead.')
        return
      }
      setSearchLocation(location)
    })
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
    setOpenPanel(null)
    setSuggestionsOpen(false)
    setSelectedCentreId(null)

    const choice = nextSuggestion(
      data.centres,
      searchLocation,
      radius,
      availabilityOf,
      new Set(shownSuggestions),
    )

    if (!choice) {
      setSuggestionMessage(
        shownSuggestions.length === 0
          ? 'No open centre is available to suggest within the current search radius.'
          : 'No further open centre is available to suggest. Start the suggestion again.',
      )
      return
    }

    setShownSuggestions((shown) => [...shown, choice.id])
    setSelectedCentreId(choice.id)
    setSuggestionMessage(null)
  }

  function restartSuggestions() {
    setShownSuggestions([])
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
    setDirectionsMessage(null)
  }

  function requestDirections(centre: CentreRecord) {
    if (availabilityOf(centre) === 'closed') {
      setDirectionsMessage(null)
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
  const atMaximumRadius = radius >= MAX_RADIUS_METERS

  function showPanel(panel: 'filters' | 'results' | 'saved') {
    setOpenPanel(openPanel === panel ? null : panel)
    setSelectedCentreId(null)
    setSuggestionsOpen(false)
    setSuggestionMessage(null)
  }

  function selectCentre(centreId: string) {
    setSelectedCentreId(centreId)
    setDirectionsMessage(null)
    setOpenPanel(null)
    setSuggestionsOpen(false)
    setSuggestionMessage(null)
  }

  function showCentreDetails(centreId: string) {
    setOpenPanel(null)
    setDirectionsMessage(null)
    setSuggestionsOpen(false)
    setSelectedCentreId(null)
    openCentreDetails(centreId)
  }

  function changeSuggestionsOpen(open: boolean) {
    setSuggestionsOpen(open)
    if (open) {
      setOpenPanel(null)
      setSelectedCentreId(null)
      setSuggestionMessage(null)
    }
  }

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

    if (postalLookupPending) return <p className="search-status" role="status">Finding postal code...</p>
    if (postalError) return <p className="search-error" role="status">{postalError}</p>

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
        onSelect={selectCentre}
        onOpen={showCentreDetails}
      />
    )
  }

  return (
    <main className="search-screen">
      <h1 className="sr-only">Search hawker centres</h1>
      <section className={`search-surface${suggestionMessage ? ' has-location-feedback' : ''}`} aria-label="Search and results">
        <CentreMap
          centres={results}
          origin={searchLocation}
          selectedCentreId={selectedCentreId}
          onSelect={selectCentre}
          onOpen={showCentreDetails}
          favouriteIds={favouriteIds}
          favouritePendingId={favouritePendingId}
          favouriteError={favouriteError}
          onToggleFavourite={(centre) => void toggleFavourite(centre)}
          onDirections={requestDirections}
        />
        <div className="search-top-band">
        <div className="search-top-row">
        <LocationBar
          searchText={searchText}
          onSearchTextChange={(value) => {
            setSearchText(value)
            if (value.trim()) setHasSearched(true)
          }}
          suggestionsOpen={suggestionsOpen}
          onSuggestionsOpenChange={changeSuggestionsOpen}
          suggestions={suggestions}
          onSelectSuggestion={handleSelectSuggestion}
        />
        <button type="button" className="search-bookmarks" aria-label="Favourite Centres" title="Favourite Centres" aria-expanded={openPanel === 'saved'} onClick={() => showPanel('saved')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z" /></svg>
        </button>
        </div>
        {locationMessage && !hasSearched ? <p className="search-location-notice" role="status">{locationMessage}</p> : null}
        {locationPrompt ? <div className="search-location-prompt" role="dialog" aria-label="Location access">
          <p>Use your location to find nearby hawker centres?</p>
          <div><button type="button" className="search-button" onClick={handleUseDeviceLocation} disabled={locating}>{locating ? 'Finding location...' : 'Enable location'}</button>
          <button type="button" className="search-button search-button-quiet" onClick={() => setLocationPrompt(false)}>Not now</button></div>
        </div> : null}

      {openPanel === 'filters' ? <div className="search-controls" id="search-advanced-panel">
        <h2 className="search-panel-title">Advanced search</h2>
        <label className="search-field" htmlFor="search-radius">
          Distance · {radius / 1000} km
          <input id="search-radius" type="range" min="2" max={MAX_RADIUS_METERS / 1000} step={RADIUS_STEP_METERS / 1000} value={radius / 1000} onChange={(event) => { const next = Number(event.target.value) * 1000; rememberRadiusMeters(next); setRadius(next) }} />
        </label>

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

          <div className="search-field">
            <span>Availability</span>
            <div className="search-availability-toggles">
              <button type="button" aria-pressed={availabilityFilter === 'open'} onClick={() => setAvailabilityFilter(availabilityFilter === 'open' ? 'any' : 'open')}>Open</button>
              <button type="button" aria-pressed={availabilityFilter === 'closed'} onClick={() => setAvailabilityFilter(availabilityFilter === 'closed' ? 'any' : 'closed')}>Closed</button>
            </div>
          </div>
      </div> : null}

      {directionsMessage ? (
        <p className="search-error" role="status">
          {directionsMessage}
        </p>
      ) : null}
        </div>

        <div className="search-bottom-actions">
          <button type="button" className="search-button" aria-expanded={openPanel === 'results'} onClick={() => showPanel('results')}>
            {results.length} Centres Nearby
          </button>
          <button type="button" className="search-button" aria-expanded={openPanel === 'filters'} aria-controls="search-advanced-panel" onClick={() => showPanel('filters')}>
            Advanced Search
          </button>
          <button type="button" className="search-button" aria-pressed={selectedCentreId !== null && shownSuggestions.includes(selectedCentreId)} onClick={handleSuggest} disabled={!data}>Suggest Centres</button>
        </div>
        {suggestionMessage ? <p className="search-location-feedback" role="status">{suggestionMessage}{shownSuggestions.length > 0 ? <button type="button" onClick={restartSuggestions}>Start again</button> : null}</p> : null}
        {openPanel === 'saved' ? <div className="search-saved-panel">{data
          ? <FavouritesStrip favourites={favourites} centresById={centresById} availabilityOf={availabilityOf} status={favouritesStatus} onOpen={showCentreDetails} />
          : <p className="search-status">{loadStatus === 'error' ? 'Centre details are unavailable.' : 'Loading saved centres...'}</p>
        }</div> : null}
        {openPanel === 'results' || (openPanel === null && !suggestionMessage && (!suggestionsOpen || suggestions.length === 0) && (loadStatus !== 'ready' || results.length === 0)) ? <div className="search-bottom">{bottomBand()}</div> : null}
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
