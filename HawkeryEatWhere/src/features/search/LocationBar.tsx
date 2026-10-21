// Top band controls: the search box, the current search location, and the manual
// fallback for entering a postal code or an area when device location is not available.
// The search box is a combobox: it filters as you type and offers matching centres.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { CentreRecord } from '../../lib/centreData/models'

export type LocationBarProps = {
  searchText: string
  onSearchTextChange: (value: string) => void
  // Centres that match the current term, nearest first. Already loaded, no new request.
  suggestions: CentreRecord[]
  onSelectSuggestion: (centre: CentreRecord) => void
  locationLabel: string | null
  manualEntry: string
  onManualEntryChange: (value: string) => void
  onManualSubmit: () => void
  onUseDeviceLocation: () => void
  // The panel is controlled so the empty state can open it and move focus to the input.
  locationOpen: boolean
  onLocationOpenChange: (open: boolean) => void
  locating: boolean
  message: string | null
}

function LocationBar({
  searchText,
  onSearchTextChange,
  suggestions,
  onSelectSuggestion,
  locationLabel,
  manualEntry,
  onManualEntryChange,
  onManualSubmit,
  onUseDeviceLocation,
  locationOpen,
  onLocationOpenChange,
  locating,
  message,
}: LocationBarProps) {
  const manualInputRef = useRef<HTMLInputElement | null>(null)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)

  // Opening the panel from the empty state puts the cursor where the user has to type.
  useEffect(() => {
    if (locationOpen) manualInputRef.current?.focus()
  }, [locationOpen])

  const showSuggestions = suggestionsOpen && suggestions.length > 0

  function choose(centre: CentreRecord) {
    onSelectSuggestion(centre)
    setSuggestionsOpen(false)
    setActiveSuggestion(-1)
  }

  // Arrow keys walk the list, Enter takes the highlighted entry, Escape closes it.
  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!showSuggestions) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveSuggestion((current) => (current + 1) % suggestions.length)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveSuggestion((current) => (current - 1 + suggestions.length) % suggestions.length)
      return
    }
    if (event.key === 'Enter' && activeSuggestion >= 0) {
      event.preventDefault()
      choose(suggestions[activeSuggestion])
      return
    }
    if (event.key === 'Escape') {
      setSuggestionsOpen(false)
      setActiveSuggestion(-1)
    }
  }

  function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onManualSubmit()
  }

  return (
    <div className="search-top">
      <div className="search-combo">
        <label className="search-label" htmlFor="search-text">
          Search centres
        </label>
        <input
          id="search-text"
          className="search-input"
          type="search"
          value={searchText}
          placeholder="Name, postal code, or area"
          autoComplete="off"
          role="combobox"
          aria-expanded={showSuggestions}
          aria-controls="search-suggestions"
          aria-autocomplete="list"
          aria-activedescendant={
            showSuggestions && activeSuggestion >= 0
              ? `search-suggestion-${activeSuggestion}`
              : undefined
          }
          onChange={(event) => {
            setSuggestionsOpen(true)
            setActiveSuggestion(-1)
            onSearchTextChange(event.target.value)
          }}
          onFocus={() => setSuggestionsOpen(true)}
          onBlur={() => setSuggestionsOpen(false)}
          onKeyDown={handleSearchKeyDown}
        />

        {showSuggestions ? (
          <ul id="search-suggestions" className="search-suggestions" role="listbox">
            {suggestions.map((centre, index) => (
              <li
                key={centre.id}
                id={`search-suggestion-${index}`}
                role="option"
                aria-selected={index === activeSuggestion}
                className={`search-suggestion-option${index === activeSuggestion ? ' is-active' : ''}`}
                // Keeping focus on the input lets the click finish before the list closes.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(centre)}
              >
                <span className="search-suggestion-name">{centre.name}</span>
                <span className="search-suggestion-meta">{centre.postalCode ?? ''}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <p className="search-location">
        {locationLabel ? `Searching near ${locationLabel}.` : 'Set your search location to begin.'}
      </p>

      <details
        className="search-disclosure"
        open={locationOpen}
        onToggle={(event) => onLocationOpenChange(event.currentTarget.open)}
      >
        <summary>Set search location</summary>
        <form className="search-manual" onSubmit={handleManualSubmit}>
          <label className="search-label" htmlFor="search-manual">
            Postal code or area
          </label>
          <input
            id="search-manual"
            ref={manualInputRef}
            className="search-input"
            type="text"
            inputMode="text"
            autoComplete="postal-code"
            value={manualEntry}
            placeholder="For example 069111 or Maxwell"
            onChange={(event) => onManualEntryChange(event.target.value)}
          />
          <p className="search-note">
            Entries are matched to hawker centre locations. Use an area name such as Maxwell
            or Tekka, or the postal code of a hawker centre.
          </p>
          <button type="submit" className="search-button">
            Use this location
          </button>
        </form>
        <button
          type="button"
          className="search-button search-button-quiet"
          onClick={onUseDeviceLocation}
          disabled={locating}
        >
          {locating ? 'Finding your location...' : 'Use my device location'}
        </button>
      </details>

      {message ? (
        <p className="search-error" role="status">
          {message}
        </p>
      ) : null}
    </div>
  )
}

export default LocationBar
