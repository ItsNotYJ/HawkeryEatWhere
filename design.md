# Design Document

## Overview

The **search** feature is the second of five feature specs that build on the completed **foundation** spec. It delivers hawker-centre discovery inside the foundation App Shell: setting a Search Location, finding Centres on a compact map and in a list, searching, filtering, sorting, viewing Centre details, getting directions, requesting a Centre suggestion, seeing scheduled closures, and managing Favourites. Today `src/features/search/SearchScreen.tsx` is a stub that renders a single heading. This design turns it into the three-band Search Screen and the supporting modules.

Search reuses foundation and does not redefine it. It renders inside the App Shell and uses the design tokens, the accessibility baseline, the loading and feedback pattern, and the `SimulatedValue` convention (foundation R11, R12, R13, R14, R15). It reads per-user records through owner-scoped Firestore access and the existing favourites service (foundation R6). It confines all raw dataset parsing to the data.gov.sg adapter `server/dataGovSg.ts` and consumes only its models (foundation R10, NFR-MAI-01). It uses the standalone-development-via-stubs provider pattern for the Centre Data Access Module (foundation R9, NFR-TES-01).

### Ownership this spec takes (two Home seams)

Search owns and builds the real implementation of two seams that the **home** spec declared on the consuming side and backs today with Home-provided stubs under `src/features/home/seams/`.

1. **The shared Centre Details Screen** (SRS UC-03, search R7). Search builds and renders it, placed at a shared location both features import. It is the real implementation of `CentreDetailsSeam.openCentreDetails(centreId)` that Home consumes.
2. **The Centre Data Endpoint and shared Centre Data Access Module** (search R3). A new Vercel serverless function wraps `server/dataGovSg.ts` server-side and serves Centre and Closure records to the browser over HTTPS, keeping `DATA_GOV_SG_API_KEY` server-side only. The client-side access module exposes `lookupCentre(centreId)`, the real implementation of `CentreLookupSeam.lookupCentre` that Home consumes, plus a discovery read for centres and closures.

At merge, Home's provider swaps its two stubs for these real implementations with no change to Home code against the agreed seam shapes. The swap point is Home's seam provider: it imports `openCentreDetails` from the shared Centre Details Screen module and `lookupCentre` from the shared Centre Data Access Module, in place of the stub implementations.

### Component diagram

```mermaid
graph TD
  SS[SearchScreen three-band composition]
  TOP[Top band search bar plus Favourites list]
  MID[Middle band compact Leaflet map]
  BOT[Bottom band scrollable Centre list]
  CD[[Centre Details Screen shared, Search owns]]
  CDAM[Centre Data Access Module shared client]
  EP[Vercel Centre Data Endpoint]
  AD[data.gov.sg adapter server dataGovSg.ts]
  NEA[(data.gov.sg datasets)]
  FAV[favourites service favouriteService.ts]

  SS --> TOP
  SS --> MID
  SS --> BOT
  TOP --> FAV
  TOP --> CDAM
  BOT --> CDAM
  MID --> CDAM
  SS --> CD
  TOP --> CD
  BOT --> CD
  CD --> CDAM
  CD --> FAV
  CDAM -->|HTTPS| EP
  EP -->|Node runtime, server-side key| AD
  AD --> NEA

  HSEAM[[Home seams, Home consuming side]]
  HSEAM -. openCentreDetails backed by .-> CD
  HSEAM -. lookupCentre backed by .-> CDAM
```

Traceability note. Every decision below cites the search requirement numbers R1 to R13, the reused foundation R-numbers, and the SRS FR and NFR IDs it serves, so a developer wiring the real sources at merge can trace a decision back to its contract.

## Architecture

Search follows the foundation layering with one-directional dependencies. UI never reaches the network or raw datasets, the access module never renders, and all raw dataset parsing stays in the adapter behind the serverless boundary (foundation NFR-MAI-01, NFR-MAI-02).

| Layer | Location | Responsibility | Rule it honors |
| --- | --- | --- | --- |
| UI screen and bands | `src/features/search/SearchScreen.tsx`, band components under `src/features/search/` | Compose the three bands, render states, host map, request details and directions | No dataset parsing, no direct network (NFR-MAI-01) |
| Shared Centre Details Screen | `src/features/search/centreDetails/CentreDetailsScreen.tsx` and `openCentreDetails.ts` | Render one Centre's details and closures, host directions and favourite actions | Search owns, Home consumes (search R7) |
| Pure discovery logic | `src/features/search/logic/` | Distance, filter, sort, availability, closing-soon, open-alternatives, substring match | Pure, unit and property testable (NFR-MAI-02, NFR-TES-01) |
| Centre Data Access Module | `src/lib/centreData/` (shared) | Fetch centres plus closures and resolve a centre id over HTTPS, typed errors, stub seam | Shared by Search and Home, single client data path (search R3, NFR-MAI-02) |
| Favourites service | `src/features/favourites/favouriteService.ts` (foundation) | `addFavourite`, `removeFavourite`, `listFavourites` | Reused, owner scoped (foundation R6) |
| Vercel serverless function | `api/centre-data.ts` | Run the adapter server-side on the Node runtime, read `DATA_GOV_SG_API_KEY` from env, serve JSON | Confines data.gov.sg calls server-side (search R3, NFR-MAI-01) |
| External-data adapter | `server/dataGovSg.ts` (foundation) | Fetch, validate, map NEA datasets, typed `DataGovSgError` | All raw parsing confined here (foundation R10) |

The Centre Data Access Module lives at a shared location, `src/lib/centreData/`, chosen so both Search and Home import the same client module rather than Search owning a path Home must reach into. This keeps one client data path for the whole app and matches the foundation shared-library placement under `src/lib/`.

```mermaid
graph TD
  UI[UI SearchScreen, bands, Centre Details Screen]
  LOGIC[Pure discovery logic src features search logic]
  CDAM[Centre Data Access Module src lib centreData]
  EP[Vercel serverless api centre-data]
  AD[data.gov.sg adapter server dataGovSg.ts]
  FAV[favourites service]
  LIB[Firebase access src lib]
  NEA[(data.gov.sg datasets)]
  FS[(Cloud Firestore)]

  UI --> LOGIC
  UI --> CDAM
  UI --> FAV
  CDAM -->|HTTPS JSON| EP
  EP -->|Node runtime| AD
  AD --> NEA
  FAV --> LIB
  LIB --> FS
```

The pure discovery logic takes plain inputs and returns plain outputs, so it is unit and property testable without a browser, Leaflet, or the network (foundation NFR-TES-01). The Centre Data Access Module keeps a stub implementation behind the same interface so Search and Home compile and run standalone before the endpoint is deployed, matching the foundation provider pattern (foundation R9, search R3 AC8).

## Components and Interfaces

### Centre Data Endpoint (`HawkeryEatWhere/api/centre-data.ts`)

A new Vercel serverless function. There is no `api/` directory and no `vercel.json` in the application folder today, so both are new work introduced by this design. The Vite application root is `HawkeryEatWhere/`, so the function and `vercel.json` live there and the Vercel project root directory is set to that folder. The repo deploys the Vite frontend to Vercel, and this function is deployed alongside it as a serverless Node function.

Runtime and secret. The function runs on the Vercel Node runtime, not the Edge runtime, because the adapter uses `process.env.DATA_GOV_SG_API_KEY` and `AbortSignal.timeout`. The key is read from the Vercel environment server-side and sent by the adapter as the `x-api-key` header. It is never shipped to the browser (search R3 AC2, foundation R10 AC5, NFR-REL-04, SRS 3.4).

What it serves. One combined discovery payload so the client makes a single request for a discovery pass, which also simplifies the superseded-request handling in search R4 AC7. The function calls `fetchCentres`, `fetchClosures`, and `closuresByCentreId`, then serves centres, the centre-id to closure mapping as serializable entries, and both dataset sources (search R3 AC1). The raw closure list is not served, because the client reads closures only through the centre-id mapping.

```typescript
// HawkeryEatWhere/api/centre-data.ts response body shape (serialized over HTTPS JSON)
export type CentreDataPayload = {
  centres: CentreRecord[]              // from fetchCentres
  closuresByCentreId: [string, ClosureRecord][] // Map entries, rebuilt into a Map client-side
  centresSource: DatasetSource         // publisher lastUpdatedAt plus fetchedAt
  closuresSource: DatasetSource
}

// On adapter failure the function responds with a typed error body and a matching HTTP status.
export type CentreDataErrorBody = {
  error: { kind: 'unavailable' | 'rate_limited' | 'invalid_data' }
}
```

Error mapping. The function catches `DataGovSgError` and maps its `kind` to the error body and an HTTP status: `rate_limited` to 429, `unavailable` to 503, `invalid_data` to 502. Any non-`DataGovSgError` throw maps to `unavailable` so the client always receives one of the three known kinds and never an unmapped failure (search R3 AC5, foundation R10 AC2). The function does not retry internally, matching the adapter contract. Retry is a client action that re-issues the same request (search R3 AC5, foundation R10 AC3).

Caching. The function may set a short `Cache-Control: s-maxage` on success so the Vercel edge can serve repeated discovery reads without re-polling data.gov.sg on every request.

```
ponytail: server cache is a short shared edge TTL only, no per-centre invalidation and no
background refresh. Ceiling, a cached payload can be up to the TTL old, which is well within
the 24h staleness bound the client already enforces from source.lastUpdatedAt. The client
never treats a stale period as current regardless of cache age (search R3 AC6, R9 AC6).
Upgrade path, add a scheduled revalidate or a per-dataset ETag if read volume grows.
```

### Centre Data Access Module (`src/lib/centreData/`)

The shared client module both Search and Home use to read Centre and Closure records over HTTPS. It parses the endpoint response into typed values, rebuilds the closure map, and surfaces the three error kinds as a typed error. It never calls data.gov.sg directly (search R3 AC2, AC3).

```typescript
// src/lib/centreData/index.ts
import type { CentreRecord, ClosureRecord, DatasetSource } from '../../../server/dataGovSg' // type-only import

export type CentreDataError = { kind: 'unavailable' | 'rate_limited' | 'invalid_data' }

export type DiscoveryData = {
  centres: CentreRecord[]
  closuresByCentreId: Map<string, ClosureRecord>
  centresSource: DatasetSource
  closuresSource: DatasetSource
}

export interface CentreDataModule {
  // Discovery read for the whole set. Rejects with a CentreDataError on failure.
  fetchDiscoveryData(signal?: AbortSignal): Promise<DiscoveryData>

  // Resolve one centre id to its record, or null when unavailable.
  // This is the real implementation of Home's CentreLookupSeam.lookupCentre.
  lookupCentre(centreId: string): Promise<CentreRecord | null>
}
```

`fetchDiscoveryData` accepts an `AbortSignal` so the UI can discard a superseded in-flight request (search R4 AC7). `lookupCentre` resolves a stable centre id to its `CentreRecord` by reading the discovery payload and selecting the matching id, returning `null` when no centre matches or the data is unavailable, which satisfies Home's `CentreLookupSeam` shape exactly (search R3 AC4, home seam).

Provider and stub. A provider selects the real HTTPS-backed module or an in-repo stub, mirroring foundation `getOperations`. The stub returns a fixed small set of centres and closures and resolves `lookupCentre` from that set, so Search and Home run and are testable before the endpoint is deployed (search R3 AC8, foundation R9).

```typescript
// src/lib/centreData/provider.ts
export function getCentreData(): CentreDataModule {
  return import.meta.env.VITE_USE_REAL_CENTRE_DATA ? httpCentreData : stubCentreData
}
```

Freshness. The module keeps `centresSource.lastUpdatedAt` and `fetchedAt` separate exactly as the adapter does, so availability logic can apply the 24h staleness rule and never present stale data as current (search R3 AC6, R9 AC6, foundation R10 AC6).

### SearchScreen and the three bands (`src/features/search/`)

`SearchScreen` replaces the current stub. It holds the discovery state (Search Location, Search Radius, search text, filters, sort order, Selected Date, include-closed toggle, the latest `DiscoveryData`, loading and error state, and the selected centre id) and composes three vertical bands (search R11 AC1).

- `LocationBar` and `FavouritesStrip` in the top band. The search bar plus the user's favourited Centres below it.
- `CentreMap` in the middle band. The compact Leaflet map, sized 28 to 38 percent of screen height (search R11 AC2). This design targets roughly one third, 33 percent.
- `CentreList` in the bottom band. The scrollable, independently scrollable Centre list (search R11 AC4).

The screen keeps all three bands usable from 360px to 430px with no horizontal scroll and no clipped essential content (search R11 AC3, foundation R11). Switching emphasis between map and list preserves Search Location, Search Radius, search text, filters, and sort order, since all of these live in `SearchScreen` state, not in a band (search R2 AC4). The same filtered and sorted centre set feeds both the map markers and the list, so they always agree (search R2 AC3, R4 AC6). Selecting a marker or a list entry sets the selected centre id, which both the map and the list read to show a visible highlight with a non-color cue (search R2 AC5, foundation R13).

Loading and error. A discovery request that has not completed within 3 seconds shows a loading indicator in the Centre list (search R3 AC7, NFR-PER-03). A failed discovery read shows the endpoint error kind with a retry that re-issues the same request (search R3 AC5). A no-results state shows an explicit message and no markers and no list entries, plus an increase-radius control when below the maximum radius (search R5 AC1, AC2).

### Centre Details Screen (`src/features/search/centreDetails/`)

The shared screen that shows one Centre's details. Search owns and builds it. It is placed under `src/features/search/centreDetails/` and both the screen component and the `openCentreDetails` entry are exported so Home's seam provider imports them at merge.

```typescript
// src/features/search/centreDetails/CentreDetailsScreen.tsx
export type CentreDetailsProps = {
  centre: CentreRecord            // resolved record, or resolved by id when only an id is known
  closure: ClosureRecord | null   // from closuresByCentreId, null means unknown not open
  selectedDate: string            // the Selected Date, defaults to current date
  searchLocation: { latitude: number; longitude: number } | null // for distance, may be null
  source: DatasetSource           // for data source and publisher last-updated display
}

// src/features/search/centreDetails/openCentreDetails.ts
// Real implementation of Home's CentreDetailsSeam.openCentreDetails.
// Resolves the id to a record through the Centre Data Access Module, then shows the screen.
export function openCentreDetails(centreId: string): void
```

What it renders (search R7 AC2, AC4, AC5): name, address, centre type, stall count, photograph, distance from the Search Location, the Scheduled Availability for the Selected Date, each applicable closure period's start date, end date and reason, and the data source with the publisher's last-updated time. Optional fields that are unavailable (address, stall count, photograph, or distance) are omitted rather than filled with a fabricated value (search R7 AC3). It presents a directions action and a Favourite action for the Centre (search R7 AC6, directions covered in R8, favourite in R13).

Seam implementation (search R7 AC7, home seam). `openCentreDetails(centreId)` is the real implementation of Home's `CentreDetailsSeam`. It resolves the id to a `CentreRecord` through the Centre Data Access Module, gets the associated `ClosureRecord` through `closuresByCentreId`, defaults the Selected Date to the current date, and shows `CentreDetailsScreen`. At merge, Home's seam provider imports this `openCentreDetails` in place of its stub, so Home's calling code is unchanged.

Failure (search R7 AC8). If the id cannot be resolved or the Centre is unavailable, the screen shows an error that the details could not be opened and returns the user to the prior screen rather than rendering a fabricated or empty detail view.

### Pure discovery logic (`src/features/search/logic/`)

All the input-driven decisions live here as pure functions so they are unit and property testable without the UI.

- `distanceMeters(a, b)`. Straight-line haversine distance between two latitude and longitude points (search R2 AC1, R4).
- `withinRadius(centres, origin, radiusMeters)`. Keep exactly the centres whose distance from the origin is less than or equal to the radius (search R2 AC1, AC2).
- `matchesSearch(centre, term)`. True when the trimmed, lower-cased term is a substring of the centre name, postal code, or area, case-insensitively (search R4 AC1).
- `applyFilters(centres, filters, availabilityOf)`. Restrict by centre type, Scheduled Availability, and distance. The healthier-options filter degrades gracefully where the dataset does not populate the field, making the absence explicit rather than inventing a value (search R4 AC2, AC3).
- `sortCentres(centres, order, origin)`. Order by distance, name, or stall count. The result is a stable permutation of the input set (search R4 AC4).
- `availabilityOn(closure, selectedDate, source, now, closingSoonDays)`. Derive open, closing soon, or closed for the Selected Date, from confirmed periods only, applying the staleness rule (search R9, detailed below).
- `openAlternatives(closedCentre, centres, selectedDate, availabilityOf)`. Centres within the current radius not recorded as closed on the Selected Date, excluding the closed centre, ordered nondecreasing by distance from the closed centre (search R10 AC3).
- `nextSuggestion(centres, origin, radius, selectedDate, availabilityOf, alreadyShown)`. Pick one centre within radius not closed on the Selected Date and not already shown in the current sequence (search R6).

### Reused favourites service (`src/features/favourites/favouriteService.ts`)

Search uses the existing foundation favourites service unchanged: `addFavourite`, `removeFavourite`, `listFavourites`, over `Favourite { centreId, savedAt }`. This is the real favourites management that Home displays read-only (search R13, foundation R6).

## Discovery flow and selection

```mermaid
sequenceDiagram
  participant U as Registered User
  participant S as SearchScreen
  participant M as Centre Data Access Module
  participant E as Vercel Centre Data Endpoint
  participant A as data.gov.sg adapter
  U->>S: set Search Location, criteria
  S->>M: fetchDiscoveryData(signal)
  M->>E: HTTPS GET /api/centre-data
  E->>A: fetchCentres, fetchClosures, closuresByCentreId
  A-->>E: records plus sources, or DataGovSgError
  alt success
    E-->>M: CentreDataPayload
    M-->>S: DiscoveryData
    S->>S: withinRadius, matchesSearch, applyFilters, sortCentres
    S-->>U: markers and list, in sync
  else failure
    E-->>M: typed error body plus status
    M-->>S: reject CentreDataError
    S-->>U: show error kind, offer retry (same request)
  end
```

## Location (R1)

`SearchScreen` requests device geolocation once per authenticated session when the user opens discovery, and waits at most 10 seconds for it to resolve (search R1 AC1). On grant, the device location becomes the Search Location and the discovery origin (search R1 AC2). If the request does not resolve within 10 seconds, or permission is denied or geolocation is unavailable, the screen offers manual entry of a 6-digit Singapore postal code or an area as the Search Location (search R1 AC3, AC4). While no Search Location is set, the screen does not auto-request geolocation again and does not present discovery results, it prompts the user to set a Search Location (search R1 AC5). Initiating "set location again" requests geolocation permission again (search R1 AC6). A manual entry that cannot be resolved shows a could-not-resolve message and leaves the current Search Location unchanged (search R1 AC7).

Resolving a manual postal code or area to coordinates. There is no geocoding dependency in the repo. This design resolves a manual entry by matching it against the already-fetched centre set: a 6-digit postal code resolves to the coordinates of a centre with that postal code, and an area term resolves to the coordinates of the nearest name or address substring match, with the entry rejected as unresolvable when nothing matches.

```
ponytail: manual-location resolution reuses centre coordinates instead of a geocoder.
Ceiling, a postal code or area with no nearby centre in the dataset cannot be resolved and
is reported unresolvable, and resolution accuracy is centre-granularity not street-granularity.
Upgrade path, add a lightweight postal-to-latlng lookup or a geocoding provider behind the
same resolve function without changing the Location flow (search R1 AC3, AC4, AC7).
```

## Search, filter, and sort (R4)

Filtering and sorting run client-side over the fetched centre set, so a change does not re-poll data.gov.sg and updates well within the 5-second target (search R4 AC5, NFR-PER-02). Search matches the trimmed term as a case-insensitive substring of name, postal code, or area (search R4 AC1). Filters restrict by centre type, Scheduled Availability, and distance, with healthier-options degrading gracefully (search R4 AC2, AC3). Sort orders by distance, name, or stall count and returns a stable permutation of the matched set (search R4 AC4). Every criteria change applies to both the map and the list from the same computed set (search R4 AC6). When criteria change while a prior discovery read is in flight, the screen aborts the superseded request through its `AbortSignal` so only the latest results render (search R4 AC7).

No results and radius expansion (search R5). When zero centres match, the screen shows an explicit no-results message with no markers and no list entries, and, while below the maximum radius, a control to increase the Search Radius by one step. Increasing the radius re-runs discovery with the unchanged location, search text, filters, and sort order, replacing the message with any matches. At the maximum radius the increase control is disabled so expansion is bounded (search R5 AC1 to AC5). The radius default, step, and maximum are team-confirmable defaults, chosen for testability.

## Closures and Scheduled Availability (R9)

Closure records are read through the Centre Data Access Module and associated to centres by the adapter's unique postal-code match `closuresByCentreId`. A missing map entry means unknown, not open (search R9 AC1, foundation R10 AC4). When no Selected Date is set, discovery defaults it to the current date, and selecting a date evaluates each centre's availability for that date (search R9 AC2, AC3).

`availabilityOn` derives open, closing soon, or closed for the Selected Date using confirmed periods only, those with both a start date and an end date. A centre is closed when the Selected Date falls within a confirmed period, closing soon when a confirmed period's start date falls within the closing-soon window measured forward from the Selected Date, and open otherwise (search R9 AC4, AC5). The closing-soon window is a configurable 1 to 7 days with a default of 7 days, as the team confirmed in `requirements.md`.

```
ponytail: closing-soon window defaults to 7 days within a 1..7 configurable range.
Ceiling, 7 days is the team-confirmed default in requirements.md and the 24h staleness rule
still applies. Upgrade path, surface the window as a user or config setting over the same
availabilityOn input.
```

Staleness. Data whose publisher `lastUpdatedAt` is more than 24 hours before now is treated as stale, and a partial or stale period is never presented as a current availability determination. When current data cannot be retrieved, the status is labeled unavailable rather than shown as a confirmed open or closed (search R9 AC6, R3 AC6, foundation R10 AC6). Availability is shown with a non-color cue in addition to any color (search R9 AC5, foundation R13). When a centre is closed or closing soon, the applicable period's start date, end date, and reason are shown, along with the data source and the publisher's last-updated time (search R9 AC7, AC8).

## Suggestion (R6)

A suggestion request defaults the Selected Date to the current date when unset and returns exactly one centre within the current radius that is not recorded as closed on the Selected Date (search R6 AC1). Requesting another suggestion returns a different open centre within radius not already shown in the current sequence (search R6 AC2). Closed centres are excluded (search R6 AC3). When no centre within radius is open on the Selected Date, the screen says so (search R6 AC4). When no further distinct open centre remains, the screen informs the user and allows the sequence to restart (search R6 AC5).

## Directions and external map handoff (R8)

Selecting the directions action opens the configured External Map Service with the Centre as the destination, handing off navigation without in-app turn-by-turn (search R8 AC1, AC2). A centre with no coordinates shows a directions-unavailable message and does not open the External Map Service (search R8 AC3). If the External Map Service fails to launch, the screen informs the user and shows the Centre's address so it can be used elsewhere (search R8 AC4).

Include-closed toggle and closed-centre warning (R10). A toggle includes centres recorded as closed on the Selected Date in discovery results, and closed centres are excluded while the toggle is off (search R10 AC1). Requesting directions to a centre closed on the Selected Date shows a warning that names the closed centre and requires explicit acknowledgement before opening the External Map Service (search R10 AC2). The warning shows Open Alternatives, centres within the current radius not closed on the Selected Date, ordered by distance from the closed centre (search R10 AC3). The user can continue to the External Map Service for the closed centre, select an Open Alternative, or cancel (search R10 AC4, AC5). When no Open Alternative exists within radius, the warning says so while still allowing continue or cancel (search R10 AC6).

## Discovery and map (R2, R11, R12)

The compact Leaflet map renders in the middle band at roughly one third of screen height. Leaflet is not a current dependency, so this design adds `leaflet` and `@types/leaflet` as new pinned dependencies. Tiles come from MapTiler Cloud only, through an origin-restricted MapTiler frontend key read from a `VITE_MAPTILER_KEY` environment variable, with the required MapTiler Cloud attribution and the OpenStreetMap data-source attribution shown whenever the map is visible (search R12 AC1, AC2, AC3, SRS 3.3.5, 3.4). If the MapTiler tile service is unavailable, within 3 seconds the screen informs the user the base map is unavailable and keeps Centre information accessible through the list (search R12 AC4, NFR-REL-04). Markers and list entries represent the same filtered and sorted set and stay in sync on selection (search R2).

```
ponytail: map rendering stays thin, all decisions (which centres, selection, ordering) live
in the pure logic module, Leaflet only draws markers from that computed set. Ceiling, Leaflet
DOM rendering is not unit tested. Upgrade path, none needed, keep logic in pure helpers.
```

## Favourites management (R13)

Favourites are the real management surface, owned here and displayed read-only by Home. Adding a Centre saves a Favourite through `addFavourite`, removing deletes through `removeFavourite`, both owned by the authenticated Firebase uid (search R13 AC1, AC2, foundation R6). The top-band Favourites list uses `listFavourites`, ordered by `savedAt` most recent first, consistent with Home, resolving each `centreId` to its record through the Centre Data Access Module (search R13 AC3). Each listed Favourite shows that Centre's Scheduled Availability for the Selected Date derived from Closure data through the access module, not from the saved document (search R13 AC4). The Favourite action on the Centre Details Screen uses the same favourites service as the top-band list (search R13 AC5). A failed add or remove shows an error and leaves stored Favourites unchanged (search R13 AC6). An empty Favourites set shows a no-centres-saved message and no entries (search R13 AC7). A Favourites load that exceeds 3 seconds shows a loading indicator until it completes or fails (search R13 AC8, NFR-PER-03).

## Data Models

### No new Firestore collections

Search adds no Firestore collection. Favourites already exist from foundation at `users/{uid}/favourites/{centreId}` with `Favourite { centreId, savedAt }`, and Search reuses them unchanged (foundation R6).

Centre and Closure models are adapter-owned (`CentreRecord`, `ClosureRecord`, `ClosurePeriod`, `DatasetSource`, `Dataset<T>`) and are not persisted to Firestore for this prototype, per implementation.md's do-not-copy-datasets-into-Firestore rule. They flow from the adapter through the serverless endpoint to the client in-memory per discovery read (search R3, foundation R10).

### Transport shapes

The endpoint response is `CentreDataPayload` and the client parses it into `DiscoveryData` as defined above. The closure map is serialized as entries and rebuilt into a `Map` client-side, since a `Map` is not directly JSON-serializable.

### Config and environment additions

| Name | Where | Purpose |
| --- | --- | --- |
| `VITE_MAPTILER_KEY` | Frontend build env, origin-restricted | MapTiler Cloud tile key for the Leaflet map (search R12 AC3, SRS 3.4) |
| `DATA_GOV_SG_API_KEY` | Vercel server environment, already in `.env.local` | Read server-side by the adapter, sent as `x-api-key`, never shipped to the browser (search R3 AC2) |
| `VITE_USE_REAL_CENTRE_DATA` | Frontend build env, the string `true` selects the live module | Provider flag to swap the Centre Data Access Module stub for the real HTTPS module (search R3 AC8) |
| `VITE_EXTERNAL_MAP_URL` | Frontend build env, optional | Prefix of the external map service directions URL, up to the destination parameter. Defaults to Google Maps directions |
| `vercel.json` | `HawkeryEatWhere/`, new file | Sets the function duration budget for the Node runtime. The file name sets the `/api/centre-data` route, so no rewrite rule is needed |

New dependencies: `leaflet` and `@types/leaflet` as runtime and type packages, plus `@testing-library/react` for component tests. `@zxing/browser` is a scan-qr concern and is not added here.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, essentially a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

After the prework analysis, redundant criteria were consolidated. The four Centre Details render criteria (R7 AC2, AC3, AC5 and R9 AC7) became one render property. The suggestion criteria (R6 AC1, AC2, AC3) became one suggestion property. Open Alternatives and the no-alternative boundary (R10 AC3, AC6) became one alternatives property. The filter and healthier-options no-fabrication criteria (R4 AC2, AC3) became one filter property. The staleness criteria shared by discovery and closures (R3 AC6, R9 AC6) became one availability-safety property. Layout, map rendering, geolocation, external-map handoff, favourites wiring, and the endpoint-to-adapter wiring are covered by example, component, integration, or smoke tests, not properties.

### Property 1: Distance filter includes exactly centres within radius

*For any* origin point, nonnegative radius, and set of centres, `withinRadius` returns exactly the centres whose straight-line distance from the origin is less than or equal to the radius, and excludes every centre whose distance is greater.

**Validates: Requirements 2.1, 4.2**

### Property 2: Search match is case-insensitive and trimmed

*For any* centre and any search term, `matchesSearch` returns the same result for the term, the term with its letter case changed, and the term with leading and trailing whitespace added, and it matches when and only when the trimmed lower-cased term is a substring of the centre name, postal code, or area.

**Validates: Requirements 4.1**

### Property 3: Filter yields a subset and never fabricates a healthier-options value

*For any* set of centres and any applied filter, `applyFilters` returns a subset of the input in which every element matches the filter predicate, and for the healthier-options filter, a centre whose dataset field is absent is neither included as having healthier options nor excluded as lacking them, its absence stays explicit.

**Validates: Requirements 4.2, 4.3**

### Property 4: Sort is a stable permutation ordered by the chosen key

*For any* set of centres and any sort order of distance, name, or stall count, `sortCentres` returns a permutation of the input, the same multiset of centres with none added or dropped, ordered nondecreasing by the chosen key.

**Validates: Requirements 4.4**

### Property 5: Availability uses only confirmed periods and never labels from a partial or stale period

*For any* closure record, Selected Date, and dataset source, `availabilityOn` derives open, closing soon, or closed only from periods that have both a start date and an end date, and when the source publisher last-updated time is more than 24 hours before now, or the applicable period is partial, it never returns a confident open or closed derived from that period, labeling the status unavailable instead.

**Validates: Requirements 9.6, 3.6**

### Property 6: Closing soon exactly when a confirmed period start is within the window

*For any* closure record, Selected Date, and closing-soon window of 1 to 7 days, `availabilityOn` labels the centre closing soon when and only when a confirmed period's start date falls strictly after the Selected Date and within the window measured forward from the Selected Date, and the centre is not already closed on that date.

**Validates: Requirements 9.4, 9.5**

### Property 7: Open Alternatives exclude the closed centre and all centres closed on the date, ordered by distance

*For any* closed centre, set of centres within the current radius, and Selected Date, `openAlternatives` returns a list that excludes the closed centre and every centre recorded as closed on the Selected Date, and is ordered nondecreasing by distance from the closed centre, returning an empty list when no such centre exists.

**Validates: Requirements 10.3, 10.6**

### Property 8: Suggestion is open, within radius, and not already shown

*For any* set of centres, origin, radius, Selected Date, and set of already-shown centres, `nextSuggestion` returns a centre that is within the radius, not recorded as closed on the Selected Date, and not in the already-shown set, or returns none when no such centre remains.

**Validates: Requirements 6.1, 6.2, 6.3**

### Property 9: Endpoint error mapping is total over the three kinds

*For any* `DataGovSgError` kind, one of unavailable, rate_limited, or invalid_data, and for any non-`DataGovSgError` failure, the Centre Data Access Module maps the failure to exactly one of the three `CentreDataError` kinds, with a non-`DataGovSgError` mapped to unavailable, so every failure surfaces one known kind and the retry re-issues the same request.

**Validates: Requirements 3.5, 3.6**

### Property 10: Centre Details render shows available fields and never fabricates missing ones

*For any* Centre record, associated closure, and dataset source, the Centre Details render output includes each available field, name, address, centre type, stall count, photograph, and distance, plus the data source and the publisher's last-updated time, and when an optional field is absent it omits that field rather than showing a fabricated value, and it shows the applicable period's start date, end date, and reason when the centre is closed or closing soon.

**Validates: Requirements 7.2, 7.3, 7.5, 9.7**

## Error Handling

Each error is handled at its boundary and surfaces a clear, non-stale outcome.

- **Centre Data Endpoint failure.** The access module rejects with a typed `CentreDataError` carrying one of the three kinds, and `SearchScreen` shows the kind with a retry that re-issues the same request (search R3 AC5, foundation R10 AC2, AC3).
- **Data unavailable or stale.** When current Centre or Closure data cannot be retrieved, or the source is older than 24 hours, the status is labeled unavailable and never presented as a current open or closed determination (search R3 AC6, R9 AC6, foundation R10 AC6).
- **Map tile service unavailable.** Within 3 seconds the screen informs the user the base map is unavailable and keeps Centre information accessible through the list (search R12 AC4).
- **Directions launch failure.** The screen informs the user the map could not be opened and shows the Centre's address so it can be used elsewhere, and a coordinate-less centre is reported directions-unavailable without launching (search R8 AC3, AC4).
- **Centre Details open failure.** An unresolvable id or unavailable Centre shows a could-not-open error and returns the user to the prior screen (search R7 AC8).
- **Favourite add or remove failure.** The screen shows an error and leaves stored Favourites unchanged (search R13 AC6).
- **Manual location unresolvable.** The screen shows a could-not-resolve message and leaves the current Search Location unchanged (search R1 AC7).
- **Configuration errors.** The favourites service guards on the null `db` and throws a clear configuration message, preserving the foundation null-safe mode.

## Testing Strategy

The strategy reuses the existing setup. Vitest is the runner. The adapter already has `tests/dataGovSg.test.ts`, which covers `fetchCentres`, `fetchClosures`, and `closuresByCentreId`, so Search does not duplicate adapter parsing or closure-association tests.

Dual approach. Unit and example tests cover specific scenarios and edge cases. Property tests cover universal invariants across many generated inputs. Both are needed. UI layout and Leaflet DOM rendering are hard to unit test, so all input-driven decisions live in the pure logic module and the map only draws from the computed set.

### When PBT applies here

PBT applies to the pure logic in `src/features/search/logic/` and to the access module error mapping: distance and radius membership, substring match, filter, sort, availability derivation, closing-soon, open-alternatives, suggestion, and the total error-kind mapping. PBT does not apply to Leaflet rendering, the three-band layout, geolocation and external-map side effects, the favourites service wrappers, or the serverless-to-adapter wiring, which use example, component, integration, and smoke tests instead.

### Property-based testing

A property-based testing library for TypeScript is used, for example `fast-check`, matching the foundation choice, added as a dev dependency. Properties are not implemented from scratch.

- Each correctness property is implemented by a single property-based test.
- Each property test runs a minimum of 100 iterations.
- Each test is tagged with a comment referencing its design property, format **Feature: search, Property {number}: {property text}**.
- Properties 1 to 8 and 10 run in process over generated centres, closures, dates, origins, radii, terms, and already-shown sets. Property 9 runs over generated `DataGovSgError` kinds and an arbitrary non-`DataGovSgError` failure.

### Example, component, integration, and smoke tests

- **Serverless handler** integration tests with the adapter stubbed: a success builds the `CentreDataPayload` from the adapter outputs, and each `DataGovSgError` kind maps to its error body and HTTP status, including the non-`DataGovSgError` to unavailable default (search R3 AC1, AC5).
- **Centre Data Access Module** tests: the stub satisfies `CentreDataModule`, the provider flag swaps the stub for the real module, `lookupCentre` resolves a known id to its record and an unknown id to null (search R3 AC3, AC4, AC8).
- **SearchScreen three-band states** component tests: loading, no-results with and without the increase-radius control, error with retry, map and list in sync, selection highlight, emphasis switch preserving criteria, superseded request aborted, map-unavailable fallback to the list, at 360px and 430px widths (search R2, R3, R4, R5, R11, R12).
- **Centre Details Screen** component tests: available fields rendered, optional fields omitted when absent, source and last-updated shown, closure period shown when closed or closing soon, directions and favourite actions present, open-failure error and return, and type-level conformance of `openCentreDetails` to Home's `CentreDetailsSeam` (search R7).
- **Directions and warning** component tests: external launch with destination, coordinate-less directions-unavailable, launch-failure address shown, closed-centre warning requiring acknowledgement, Open Alternatives shown and selectable, continue and cancel branches, no-alternative message (search R8, R10).
- **Favourites** component tests: add and remove call the favourites service, list ordered most-recent-first, status derived from closures, add or remove failure leaves Favourites unchanged, empty and loading states (search R13).
- **Geolocation** component tests: grant sets the Search Location, denial and unavailability offer manual entry, no resolution within 10 seconds falls back to manual entry, re-initiating requests permission again (search R1).

### Deviations recorded during implementation

These decisions were taken while building the feature, after checks against the code base. Each one keeps the SRS behaviour and removes a mismatch between this design and the repository.

1. **Home seams.** The repository has no `src/features/home/seams/`, no `CentreDetailsSeam`, and no `CentreLookupSeam`. `HomeScreen` mounts `SearchScreen` directly. `lookupCentre` and `openCentreDetails` are built in the agreed shapes with a swap point comment, and no Home code is changed. Requirement 7 AC7 stays unproven until Home's consuming side exists.
2. **Details resolution.** `openCentreDetails(centreId)` records the open id, and the host resolves it from the discovery payload the screen already holds. Opening details therefore costs no second request. An id that is not in that payload shows the could-not-open message.
3. **No emphasis control.** Requirement 2 AC4 is satisfied because every criterion lives in `SearchScreen` state and all three bands stay visible. No map and list emphasis switch is introduced.
4. **Healthier options.** The dataset has no such field, so the filter exists as an optional predicate in `applyFilters` and no control is rendered. The filter area says the dataset does not provide the field.
5. **Manual location resolution.** A six digit postal code matches a centre exactly. An area name matches centre names and addresses, and several matches resolve to their centre point. No geocoder is added.
6. **Shared record types.** The record types moved to `src/lib/centreData/models.ts`, which the adapter re-exports as type-only exports. This keeps one definition and keeps the Node-only adapter out of the browser build project. The adapter behaviour is unchanged.
7. **Status words and icons.** Availability renders as open, closing soon, closed, or closure data unavailable, each with a drawn icon and a word, so colour is never the only cue. The unknown state uses a dark amber token, because a light yellow cannot reach the 4.5:1 text contrast the SRS requires.
8. **Request lifecycle.** Loading and retry are driven by one request effect keyed on an attempt counter. Loading is shown immediately, which is a strict superset of the three second rule in Requirement 3 AC7.
9. **Search autocomplete.** The search box suggests up to six centres as the user types, drawn from the already loaded records with no extra request. Selecting a suggestion fills the box with the centre name and selects it on the map. The SRS does not ask for autocomplete, so this is an addition rather than a requirement. It stays inside the radius rules, because the results themselves are unchanged.
10. **Local data endpoint.** `vite.config.ts` serves `api/centre-data` during development behind the `VITE_USE_REAL_CENTRE_DATA` flag, because Vite does not serve the `api/` folder. The deployed function is unchanged and the middleware is registered only when the flag is on.

### Review and Approval

`requirements.md` exists for this requirements-first spec. After this design is reviewed, the next phase is task creation. If gaps are found during review, this design offers to return to requirements clarification.
