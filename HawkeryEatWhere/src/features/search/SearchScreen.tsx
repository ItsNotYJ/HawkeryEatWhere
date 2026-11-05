// The Search tab keeps one discovery state for the map and the results panel.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CentreDataError,
  type CentreDataErrorKind,
  type DiscoveryData,
} from '../../lib/centreData/centreData'
import type { CentreRecord } from '../../lib/centreData/models'
import { categoryLocations, loadGoWhere, type LocationCategory } from '../../lib/centreData/goWhere'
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
import { closeCentreDetails, useOpenCentreId, openCentreDetails } from './centreDetails/openCentreDetails'
import CentreList from './CentreList'
import CentreMap from './CentreMap'
import ClosedCentreWarning from './ClosedCentreWarning'
import DirectionsOverlay from './DirectionsOverlay'
import { isRouteLocation } from '../../lib/routing'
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

function SearchScreen({ onBack, initialQuery = '', initialSaved = false, initialCentreId }: { onBack?: () => void; initialQuery?: string; initialSaved?: boolean; initialCentreId?: string }) {
  // The provider returns a stable module, so the screen reads it once. A retry bumps the
  // attempt counter, which re-runs the request effect below.
  const [centreData] = useState(getCentreData)
  const user = auth?.currentUser ?? null

  const [category, setCategory] = useState<LocationCategory>('hawkers')
  const [includeMerchants, setIncludeMerchants] = useState(false)
  const [merchants, setMerchants] = useState<CentreRecord[]>([])
  const [merchantStatus, setMerchantStatus] = useState<LoadStatus>('loading')
  const [merchantAttempt, setMerchantAttempt] = useState(0)
  const [data, setData] = useState<DiscoveryData | null>(null)
  const [loadedAt, setLoadedAt] = useState<Date | null>(null)
  const [loadStatus, setLoadStatus] = useState<LoadStatus>('loading')
  const [errorKind, setErrorKind] = useState<CentreDataErrorKind | null>(null)
  const [attempt, setAttempt] = useState(0)

  const [deviceLocation, setDeviceLocation] = useState<Coordinates | null>(cachedDeviceLocation)
  const searchLocation = deviceLocation ?? DEFAULT_LOCATION
  const [openPanel, setOpenPanel] = useState<'filters' | 'results' | 'saved' | null>(initialSaved ? 'saved' : initialQuery ? 'results' : null)
  const [locationPrompt, setLocationPrompt] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locationMessage, setLocationMessage] = useState<string | null>(null)

  const [searchText, setSearchText] = useState(initialQuery)
  const [hasSearched, setHasSearched] = useState(Boolean(initialQuery))
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  // The radius survives a remount, so widening it and then switching tabs keeps it.
  const [radius, setRadius] = useState(() => currentRadiusMeters())
  const [selectedDate] = useState(() => todayIso())
  const [availabilityFilter, setAvailabilityFilter] = useState<'any' | 'open' | 'closed'>('any')

  const [selectedCentreId, setSelectedCentreId] = useState<string | null>(null)
  const [shownSuggestions, setShownSuggestions] = useState<string[]>([])
  const [suggestionMessage, setSuggestionMessage] = useState<string | null>(null)
  const openDetailsId = useOpenCentreId()
  const [routeDestination, setRouteDestination] = useState<CentreRecord | null>(null)
  const [routeReturnId, setRouteReturnId] = useState<string | null>(null)
  const closeRoute = useCallback(() => {
    setRouteDestination(null)
    if (routeReturnId) openCentreDetails(routeReturnId)
  }, [routeReturnId])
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

  const refreshGoWhere = useCallback(() => {
    setMerchantStatus('loading')
    setMerchants([])
    setMerchantAttempt((value) => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let refresh: number | undefined
    void loadGoWhere(controller.signal).then((records) => {
      if (!controller.signal.aborted) {
        setMerchants(records); setMerchantStatus('ready')
        const expiresAt = records.reduce((earliest, record) => Math.min(earliest, Date.parse(record.source!.fetchedAt) + 86400000), Infinity)
        refresh = window.setTimeout(refreshGoWhere, Math.max(1000, expiresAt - Date.now()))
      }
    }).catch(() => {
      if (!controller.signal.aborted) setMerchantStatus('error')
    })
    return () => { controller.abort(); window.clearTimeout(refresh) }
  }, [merchantAttempt, refreshGoWhere])

  const allLocations = useMemo(() => [...(data?.centres ?? []), ...merchants], [data, merchants])
  const categoryRecords = useMemo(() => categoryLocations(allLocations, category, includeMerchants), [allLocations, category, includeMerchants])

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
        setDeviceLocation(null)
        if (permission.state === 'prompt') setLocationPrompt(true)
        else setLocationMessage('Device location is unavailable. Search for a hawker centre instead.')
      }
    }).catch(() => {
      if (active) setLocationPrompt(true)
    })
    return () => { active = false }
  }, [])

  const hasDeviceLocation = deviceLocation !== null
  useEffect(() => {
    if (!hasDeviceLocation || !navigator.geolocation?.watchPosition) return
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => setDeviceLocation({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) => { if (error.code === 1) setDeviceLocation(null) },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 },
    )
    return () => navigator.geolocation.clearWatch(watch)
  }, [hasDeviceLocation])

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
    () => new Map(allLocations.map((centre) => [centre.id, centre])),
    [allLocations],
  )

  const entryOpened = useRef(false)
  useEffect(() => {
    if (entryOpened.current || !initialCentreId || !centresById.has(initialCentreId)) return
    entryOpened.current = true
    openCentreDetails(initialCentreId)
  }, [initialCentreId, centresById])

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
    return withinRadius(categoryRecords, searchLocation, radius)
  }, [categoryRecords, searchLocation, radius])

  const results = useMemo(() => {
    if (!searchLocation || inRadius.length === 0) return []

    const term = /^S?\d{6}$/i.test(searchText.trim()) ? searchText.trim().replace(/^S/i, '') : searchText
    const matched = inRadius.filter((centre) => matchesSearch(centre, term))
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
    availabilityFilter,
    availabilityOf,
  ])

  // Suggestions use every loaded centre, so they work before a search location is set.
  // Closed centres are left out of recommendations.
  const suggestionPool = useMemo(() => {
    const centres = categoryRecords

    return centres.filter((centre) => availabilityOf(centre) !== 'closed')
  }, [categoryRecords, availabilityOf])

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
      setDeviceLocation(location)
      if (!location) {
        setLocationMessage('Device location is unavailable. Search for a hawker centre instead.')
        return
      }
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
    if (!searchLocation || (category === 'hawkers' ? !data : merchantStatus !== 'ready')) return
    setSearchText('')
    setAvailabilityFilter('any')
    setOpenPanel(null)
    setSuggestionsOpen(false)
    setSelectedCentreId(null)

    const choice = nextSuggestion(
      category === 'hawkers' ? data?.centres ?? [] : categoryRecords,
      searchLocation,
      radius,
      availabilityOf,
      new Set(shownSuggestions),
    )

    if (!choice) {
      setSuggestionMessage(
        category !== 'hawkers'
          ? `No further ${category === 'supermarkets' ? 'supermarket' : 'budget meal location'} is available within the current search radius. Start again to repeat suggestions.`
          : shownSuggestions.length === 0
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

  // Open the journey planner. A centre closed on the selected date is warned about first, and
  // the user may still continue. Nothing here blocks directions.
  function launchDirections(centre: CentreRecord) {
    if (!isRouteLocation({ latitude: centre.latitude, longitude: centre.longitude })) {
      setDirectionsMessage(
        `Directions are unavailable for ${centre.name} because it has no usable Singapore coordinates.`,
      )
      return
    }
    setDirectionsMessage(null)
    setRouteReturnId(openDetailsId)
    closeCentreDetails()
    setRouteDestination(centre)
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
    if (favouritePendingId !== null) return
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
    if (category !== 'hawkers' && merchantStatus !== 'ready') {
      return <p role="status">{merchantStatus === 'loading' ? 'Loading GoWhere locations...' : 'GoWhere locations are unavailable.'}</p>
    }
    if (category === 'hawkers' && loadStatus === 'error') {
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

    if (category === 'hawkers' && loadStatus === 'loading') {
      return (
        <p className="search-status" role="status">
          Loading hawker centres...
        </p>
      )
    }


    if (results.length === 0) {
      return (
        <div className="search-status-block">
          <p className="search-note" role="status">
            {category === 'hawkers' ? 'No hawker centres match these criteria.' : 'No locations match these criteria.'}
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

  if (routeDestination) return <DirectionsOverlay onDeviceLocation={setDeviceLocation} destination={routeDestination} deviceLocation={deviceLocation} onClose={closeRoute} />

  return (
    <main className="search-screen">
      <h1 className="sr-only">Search hawker centres</h1>
      <section className={`search-surface${suggestionMessage ? ' has-location-feedback' : ''}`} aria-label="Search and results">
        <CentreMap
          centres={results}
          origin={searchLocation}
          deviceLocation={deviceLocation}
          selectedCentreId={selectedCentreId}
          onDeselect={() => setSelectedCentreId(null)}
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
        {onBack ? <button type="button" className="search-back" aria-label="Back to Home" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
        </button> : null}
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
        <button type="button" className="search-bookmarks" aria-label="Favourite Locations" title="Favourite Locations" aria-expanded={openPanel === 'saved'} onClick={() => showPanel('saved')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z" /></svg>
        </button>
        <button type="button" className="search-filter-button" aria-label="Advanced Search" title="Filters" aria-expanded={openPanel === 'filters'} aria-controls="search-advanced-panel" onClick={() => showPanel('filters')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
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
        {category === 'hawkers' ? <label className="search-merchant-option"><input type="checkbox" checked={includeMerchants} onChange={(event) => setIncludeMerchants(event.target.checked)} />Include CDC hawkers and heartland merchants</label> : null}
        <label className="search-field" htmlFor="search-radius">
          Distance · {radius / 1000} km
          <input id="search-radius" type="range" min={RADIUS_STEP_METERS / 1000} max={MAX_RADIUS_METERS / 1000} step={RADIUS_STEP_METERS / 1000} value={radius / 1000} onChange={(event) => { const next = Number(event.target.value) * 1000; rememberRadiusMeters(next); setRadius(next) }} />
        </label>

          <div className="search-field">
            <span>Availability{category !== 'hawkers' ? ', NEA scheduled closures only' : ''}</span>
            <div className="search-availability-toggles">
              <button type="button" aria-pressed={availabilityFilter === 'open'} disabled={category !== 'hawkers'} onClick={() => setAvailabilityFilter(availabilityFilter === 'open' ? 'any' : 'open')}>Open</button>
              <button type="button" aria-pressed={availabilityFilter === 'closed'} disabled={category !== 'hawkers'} onClick={() => setAvailabilityFilter(availabilityFilter === 'closed' ? 'any' : 'closed')}>Closed</button>
            </div>
          </div>
      </div> : null}

      {directionsMessage ? (
        <p className="search-error" role="status">
          {directionsMessage}
        </p>
      ) : null}
        </div>

        <div className="search-map-dock">
        <div className="search-category-controls">
          <div className="search-category-toggle" role="group" aria-label="Location category">
            {([['budget', 'Budget meals'], ['supermarkets', 'Supermarkets'], ['hawkers', 'Hawker centres']] as const).map(([value, label]) => (
              <button type="button" key={value} aria-pressed={category === value} onClick={() => {
                setCategory(value); setSearchText(''); setSelectedCentreId(null); setAvailabilityFilter('any')
                setShownSuggestions([]); setSuggestionMessage(null); setOpenPanel(null); setSuggestionsOpen(false)
              }}>{label}</button>
            ))}
          </div>
          {(category !== 'hawkers' || includeMerchants) && merchantStatus !== 'ready' ? <p className="search-note" role="status">
            {merchantStatus === 'loading' ? 'Loading GoWhere listings...' : 'GoWhere listings are unavailable. NEA centres remain available.'}
            {merchantStatus === 'error' ? <button type="button" className="search-button" onClick={refreshGoWhere}>Retry GoWhere</button> : null}
          </p> : null}
        </div>
        <div className="search-bottom-actions">
          <button type="button" className="search-button" aria-label={`${results.length} ${category === 'hawkers' && !includeMerchants ? 'Centres' : 'Locations'} Nearby`} aria-expanded={openPanel === 'results'} onClick={() => showPanel('results')}>
            {results.length.toLocaleString()} nearby
          </button>
          <button type="button" className="search-button" aria-label={category === 'hawkers' ? 'Suggest Centres' : category === 'supermarkets' ? 'Suggest a supermarket' : 'Suggest a budget meal'} aria-pressed={selectedCentreId !== null && shownSuggestions.includes(selectedCentreId)} onClick={handleSuggest} disabled={category === 'hawkers' ? !data : merchantStatus !== 'ready'}>{category === 'hawkers' ? 'Suggest a centre' : category === 'supermarkets' ? 'Suggest a supermarket' : 'Suggest a budget meal'}</button>
        </div>
        </div>
        {suggestionMessage ? <p className="search-location-feedback" role="status">{suggestionMessage}{shownSuggestions.length > 0 ? <button type="button" onClick={restartSuggestions}>Start again</button> : null}</p> : null}
        {openPanel === 'saved' ? <div className="search-saved-panel">{data || merchants.length > 0
          ? <FavouritesStrip onRemove={centre => void toggleFavourite(centre)} pendingId={favouritePendingId} error={favouriteError} favourites={favourites} centresById={centresById} availabilityOf={availabilityOf} status={favouritesStatus} onOpen={showCentreDetails} />
          : <p className="search-status">{loadStatus === 'error' ? 'Centre details are unavailable.' : 'Loading saved locations...'}</p>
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
