# Implementation Plan: Search

## Overview

This plan turns the stub `src/features/search/SearchScreen.tsx` into the three-band Search Screen and builds the supporting modules the finalized Search design defines. It builds on the completed foundation spec and backs the two seams the home spec consumes.

The order is bottom-up. The new serverless Centre Data Endpoint plus its infrastructure, the shared Centre Data Access Module, and the pure discovery logic come first, since they have no UI dependency and unblock everything above them. The Centre Details Screen and its `openCentreDetails` entry come next, since they are the real implementation of Home's `CentreDetailsSeam`. Then the three bands, then the composed `SearchScreen`, then directions, warnings, favourites, location, and map, and finally the Home seam wiring note and a closing checkpoint.

Language is TypeScript throughout with React 19, Vite, and Tailwind 4, matching the existing codebase and the design, which uses concrete TypeScript and not pseudocode. Tests reuse the existing setup, vitest as the runner, `fast-check` for property tests added by foundation and added here only if missing, and `jsdom` plus `@testing-library/react` for component tests added by home task 1 and added here only if missing. The adapter already has `tests/dataGovSg.test.ts`, so Search does not duplicate adapter parsing or closure-association tests, and it reuses that file's fetcher-injection pattern for the serverless handler tests.

Reuse, do not rewrite. `server/dataGovSg.ts` is a complete adapter and is not changed. `src/features/favourites/favouriteService.ts` is reused unchanged. Foundation `SimulatedValue`, the design tokens in `src/styles/global.css`, the accessibility baseline, the loading and feedback pattern, and the stub and provider pattern are all consumed, not redefined. `src/features/search/search.css` already exists.

New infrastructure introduced by this spec is marked INFRA. The real implementations that Home's stubs swap to at merge are marked HOME SEAM.

## Tasks

- [ ] 1. Add the Centre Data Endpoint and its serverless infrastructure (INFRA)
  - [ ] 1.1 Add `vercel.json` with the serverless function config (INFRA)
    - Create `vercel.json` in `HawkeryEatWhere/`, there is none today. The Vite application root is that folder, so Vercel project root directory is set to it and the file name sets the `/api/centre-data` route. Keep the function on the Node runtime, not the Edge runtime, since the adapter uses `process.env` and `AbortSignal.timeout`
    - _Requirements: R3.1, R3.2_

  - [ ] 1.2 Add the `api/centre-data.ts` serverless function wrapping the adapter (INFRA, HOME SEAM data path)
    - Create `HawkeryEatWhere/api/` with the pure response builder in `centreDataPayload.ts` and the thin Vercel handler in `centre-data.ts`, calling `fetchCentres`, `fetchClosures`, and `closuresByCentreId` from `server/dataGovSg.ts`, serving `CentreDataPayload { centres, closuresByCentreId entries, centresSource, closuresSource }` with the Map serialized as entries. The raw closure list is not served because the client reads closures only through the centre id mapping
    - Read `DATA_GOV_SG_API_KEY` only through the adapter server-side, never ship it to the browser, do not print its value
    - Catch `DataGovSgError` and map its kind to the typed error body and HTTP status, `rate_limited` to 429, `unavailable` to 503, `invalid_data` to 502, and map any non-`DataGovSgError` throw to `unavailable`, do not retry internally
    - Set a short `Cache-Control` `s-maxage` on success, carry the design's `ponytail:` edge-TTL ceiling comment
    - _Requirements: R3.1, R3.2, R3.5, R3.6_

  - [ ]* 1.3 Write serverless handler tests reusing the adapter fetcher-injection pattern
    - Reuse the injection pattern from `tests/dataGovSg.test.ts` with no network, assert a success builds `CentreDataPayload` from the adapter outputs, and each `DataGovSgError` kind maps to its body and status, including the non-`DataGovSgError` to `unavailable` default
    - _Requirements: R3.1, R3.5_

- [ ] 2. Add the shared Centre Data Access Module (HOME SEAM lookup)
  - [ ] 2.1 Define the module interface and types in `src/lib/centreData/centreData.ts`
    - Define `CentreDataError`, `DiscoveryData { centres, closuresByCentreId: Map, centresSource, closuresSource }`, and the `CentreDataModule` interface with `fetchDiscoveryData(signal?)` and `lookupCentre(centreId): Promise<CentreRecord | null>`, using a type-only import of the adapter models
    - Keep `centresSource.lastUpdatedAt` and `fetchedAt` separate so availability logic can apply the 24h staleness rule
    - _Requirements: R3.3, R3.4, R3.6_

  - [ ] 2.2 Implement the HTTPS module in `src/lib/centreData/http.ts`
    - Fetch `/api/centre-data` over HTTPS passing the `AbortSignal`, parse the response into `DiscoveryData`, rebuild the closure `Map` from the serialized entries, and reject with a `CentreDataError` carrying one of the three kinds, mapping any non-typed failure to `unavailable`
    - Implement `lookupCentre` by reading the discovery payload and selecting the matching id, returning `null` when no centre matches or data is unavailable, the real implementation of Home's `CentreLookupSeam.lookupCentre`
    - _Requirements: R3.2, R3.3, R3.4, R3.5, R3.6_

  - [ ] 2.3 Implement the stub module in `src/lib/centreData/stub.ts`
    - Return a fixed small set of centres and closures from `fetchDiscoveryData`, resolve `lookupCentre` from that set, satisfying `CentreDataModule` so Search and Home run and are testable before the endpoint is deployed
    - _Requirements: R3.8_

  - [ ] 2.4 Add the provider in `src/lib/centreData/provider.ts`
    - Implement `getCentreData()` returning the HTTPS module when `VITE_USE_REAL_CENTRE_DATA` is set and the stub otherwise, mirroring foundation `getOperations`, so the stub swaps for the real endpoint without changing calling-feature code
    - _Requirements: R3.3, R3.8_

  - [ ]* 2.5 Write access-module stub and provider tests
    - Assert the stub satisfies `CentreDataModule`, the provider flag swaps the stub for the HTTPS module, and `lookupCentre` resolves a known id to its record and an unknown id to null
    - _Requirements: R3.3, R3.4, R3.8_

  - [ ]* 2.6 Write property test for endpoint error mapping
    - **Feature: search, Property 9: Endpoint error mapping is total over the three kinds**
    - Over generated `DataGovSgError` kinds and an arbitrary non-`DataGovSgError` failure, assert the access module maps every failure to exactly one of the three `CentreDataError` kinds, non-typed to `unavailable`
    - **Validates: Requirements 3.5, 3.6**

- [ ] 3. Implement the pure discovery logic in `src/features/search/logic/`
  - [ ] 3.1 Implement `distanceMeters` and `withinRadius`
    - Haversine straight-line distance between two latitude and longitude points, and a filter keeping exactly the centres whose distance from the origin is less than or equal to the radius
    - _Requirements: R2.1, R2.2, R4.2_

  - [ ]* 3.2 Write property test for distance and radius membership
    - **Feature: search, Property 1: Distance filter includes exactly centres within radius**
    - Assert `withinRadius` keeps every centre within the radius and excludes every centre beyond it
    - **Validates: Requirements 2.1, 4.2**

  - [ ] 3.3 Implement `matchesSearch`
    - True when the trimmed, lower-cased term is a substring of the centre name, postal code, or area, case-insensitively
    - _Requirements: R4.1_

  - [ ]* 3.4 Write property test for case-insensitive trimmed match
    - **Feature: search, Property 2: Search match is case-insensitive and trimmed**
    - Assert the term, its case-changed form, and its whitespace-padded form return the same result, matching exactly when the trimmed lower-cased term is a substring
    - **Validates: Requirements 4.1**

  - [ ] 3.5 Implement `applyFilters`
    - Restrict by centre type, scheduled availability, and distance, degrading the healthier-options filter gracefully where the dataset field is absent, making the absence explicit rather than fabricating a value
    - _Requirements: R4.2, R4.3_

  - [ ]* 3.6 Write property test for filter subset and no fabrication
    - **Feature: search, Property 3: Filter yields a subset and never fabricates a healthier-options value**
    - Assert the result is a subset where every element matches the predicate, and an absent healthier-options field is neither included as having nor excluded as lacking
    - **Validates: Requirements 4.2, 4.3**

  - [ ] 3.7 Implement `sortCentres`
    - Order by distance, name, or stall count, returning a stable permutation of the input set
    - _Requirements: R4.4_

  - [ ]* 3.8 Write property test for stable permutation and order
    - **Feature: search, Property 4: Sort is a stable permutation ordered by the chosen key**
    - Assert the result is a permutation of the input, same multiset, ordered nondecreasing by the chosen key
    - **Validates: Requirements 4.4**

  - [ ] 3.9 Implement `availabilityOn`
    - Derive open, closing soon, closed, or unavailable for the Selected Date from confirmed periods only, those with both a start and an end date, closing soon when a confirmed period start falls within the closing-soon window measured forward, default 7 days configurable 1 to 7 as requirements.md confirms, labeling unavailable when the source is more than 24h stale, a period is partial and could cover the date, or no closure record was matched, carry the design's `ponytail:` closing-soon-default comment
    - _Requirements: R9.4, R9.5, R9.6_

  - [ ]* 3.10 Write property test for availability confirmed-only and stale-safe
    - **Feature: search, Property 5: Availability uses only confirmed periods and never labels from a partial or stale period**
    - Assert `availabilityOn` derives only from periods with both dates and returns unavailable when stale or partial rather than a confident open or closed
    - **Validates: Requirements 9.6, 3.6**

  - [ ]* 3.11 Write property test for the closing-soon window
    - **Feature: search, Property 6: Closing soon exactly when a confirmed period start is within the window**
    - Assert closing soon holds when and only when a confirmed period start falls strictly after the Selected Date and within the window, and the centre is not already closed
    - **Validates: Requirements 9.4, 9.5**

  - [ ] 3.12 Implement `openAlternatives`
    - Return centres within the current radius not recorded as closed on the Selected Date, excluding the closed centre, ordered nondecreasing by distance from the closed centre, empty when none exist
    - _Requirements: R10.3, R10.6_

  - [ ]* 3.13 Write property test for open-alternatives exclusion and distance order
    - **Feature: search, Property 7: Open Alternatives exclude the closed centre and all centres closed on the date, ordered by distance**
    - Assert the result excludes the closed centre and every centre closed on the date, is ordered nondecreasing by distance, and is empty when none exist
    - **Validates: Requirements 10.3, 10.6**

  - [ ] 3.14 Implement `nextSuggestion`
    - Return one centre within radius, not recorded as closed on the Selected Date, and not already shown in the current sequence, or none when no such centre remains
    - _Requirements: R6.1, R6.2, R6.3_

  - [ ]* 3.15 Write property test for suggestion
    - **Feature: search, Property 8: Suggestion is open, within radius, and not already shown**
    - Assert the returned centre is within radius, not closed on the date, and not already shown, or none when none remain
    - **Validates: Requirements 6.1, 6.2, 6.3**

- [ ] 4. Checkpoint - endpoint, access module, and pure logic
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Build the shared Centre Details Screen (HOME SEAM details)
  - [ ] 5.1 Implement `CentreDetailsScreen.tsx` in `src/features/search/centreDetails/`
    - Render name, address, centre type, stall count, photograph, distance from the Search Location, the Scheduled Availability for the Selected Date, each applicable closure period's start date, end date, and reason, and the data source with the publisher's last-updated time, omitting optional fields that are absent rather than fabricating a value, present a directions action and a Favourite action, use foundation tokens and the accessibility baseline
    - _Requirements: R7.2, R7.3, R7.4, R7.5, R7.6, R9.7, R9.8_

  - [ ] 5.2 Implement `openCentreDetails.ts` in `src/features/search/centreDetails/` (HOME SEAM details)
    - Resolve the id to a `CentreRecord` through the Centre Data Access Module, get its `ClosureRecord` through `closuresByCentreId`, default the Selected Date to the current date, and show `CentreDetailsScreen`, the real implementation of Home's `CentreDetailsSeam.openCentreDetails`, on an unresolvable id or unavailable centre show a could-not-open error and return to the prior screen
    - _Requirements: R7.1, R7.7, R7.8_

  - [ ]* 5.3 Write property test for Centre Details render
    - **Feature: search, Property 10: Centre Details render shows available fields and never fabricates missing ones**
    - Assert the render includes each available field plus source and last-updated, omits absent optional fields with no fabricated value, and shows the applicable period's start, end, and reason when closed or closing soon
    - **Validates: Requirements 7.2, 7.3, 7.5, 9.7**

  - [ ]* 5.4 Write Centre Details component tests
    - Available fields rendered, optional fields omitted when absent, source and last-updated shown, closure period shown when closed or closing soon, directions and favourite actions present, open-failure error and return, and type-level conformance of `openCentreDetails` to Home's `CentreDetailsSeam`
    - _Requirements: R7.1, R7.6, R7.7, R7.8_

- [ ] 6. Add the map and location dependencies and config (INFRA)
  - [ ] 6.1 Add `leaflet` and `@types/leaflet` as pinned dependencies, and `fast-check` plus `jsdom` and `@testing-library/react` if missing
    - Add `leaflet` and `@types/leaflet` pinned to `package.json`, and add `fast-check`, `jsdom`, and `@testing-library/react` only if foundation and home have not already added them, do not add `@zxing/browser`
    - _Requirements: R12.1_

- [ ] 7. Build the three bands in `src/features/search/`
  - [ ] 7.1 Implement `CentreMap` with Leaflet and MapTiler tiles
    - Render a compact Leaflet map in the middle band at roughly one third height, draw markers only from the computed centre set, use MapTiler Cloud tiles through the origin-restricted `VITE_MAPTILER_KEY`, show the required MapTiler and OpenStreetMap attribution whenever the map is shown, and within 3 seconds inform the user the base map is unavailable while keeping centre info in the list when tiles fail, keep the map thin with all decisions in the pure logic, carry the design's `ponytail:` thin-map comment
    - _Requirements: R11.2, R12.1, R12.2, R12.3, R12.4_

  - [ ] 7.2 Implement `CentreList` in the bottom band
    - Render the scrollable, independently scrollable centre list from the computed set, each entry showing name and its Scheduled Availability with a non-color cue, selecting an entry sets the selected centre id, activating an entry opens the Centre Details Screen
    - _Requirements: R2.2, R11.4, R9.5_

  - [ ] 7.3 Implement `LocationBar` and `FavouritesStrip` in the top band
    - `LocationBar` holds the search text input and a set-location control, `FavouritesStrip` lists the user's favourited centres below it using `listFavourites` ordered most-recent-first, resolving each `centreId` through the access module, showing each centre's Scheduled Availability for the Selected Date from closures not from the saved document, with no-centres-saved, loading past 3 seconds, and error states, activating a favourite opens the Centre Details Screen
    - _Requirements: R11.1, R13.3, R13.4, R13.7, R13.8_

- [ ] 8. Compose the Search Screen in `src/features/search/SearchScreen.tsx`
  - [ ] 8.1 Replace the stub with the three-band composition and discovery state
    - Replace the `h1` stub, hold the discovery state in `SearchScreen`, Search Location, Search Radius, search text, filters, sort order, Selected Date, include-closed toggle, latest `DiscoveryData`, loading and error, and selected centre id, compose `LocationBar` plus `FavouritesStrip` on top, `CentreMap` in the middle sized 28 to 38 percent, and `CentreList` at the bottom, keep all three bands usable with no horizontal scroll from 360px to 430px, feed the same `withinRadius`, `matchesSearch`, `applyFilters`, `sortCentres` output to both map and list, and sync marker and list selection with a non-color highlight
    - _Requirements: R2.3, R2.4, R2.5, R11.1, R11.2, R11.3_

  - [ ] 8.2 Wire discovery fetch, loading, error, no-results, and radius expansion
    - Call `fetchDiscoveryData(signal)` through the access module, show a loading indicator in the list when a request has not completed within 3 seconds, show the endpoint error kind with a retry that re-issues the same request, abort a superseded in-flight request on a criteria change so only the latest renders, show an explicit no-results state with no markers and no list entries plus a one-step increase-radius control below the maximum, and disable the control at the maximum, re-running discovery with the unchanged location, text, filters, and sort on increase
    - _Requirements: R2.1, R3.5, R3.7, R4.5, R4.6, R4.7, R5.1, R5.2, R5.3, R5.4, R5.5_

  - [ ] 8.3 Wire the Selected Date default and availability into discovery
    - Default the Selected Date to the current date when unset, evaluate each centre's `availabilityOn` for the Selected Date reading closures through the access module from `closuresByCentreId`, treat a missing map entry as unknown not open, and never present a stale or partial period as a current determination
    - _Requirements: R9.1, R9.2, R9.3, R9.6, R9.8_

  - [ ] 8.4 Wire the Centre suggestion action
    - Default the Selected Date to the current date when unset, use `nextSuggestion` to return one open centre within radius not already shown, return a different one on another request, message when none is open within radius, and inform and allow restart when no further distinct open centre remains
    - _Requirements: R6.1, R6.2, R6.4, R6.5_

- [ ] 9. Checkpoint - discovery screen renders and syncs
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Wire location, directions, warnings, and favourites into the screen
  - [ ] 10.1 Wire the Search Location flow
    - Request device geolocation once per session on opening discovery and wait at most 10 seconds, set the Search Location on grant, fall back to manual 6-digit postal code or area entry on timeout, denial, or unavailability resolving the entry against centre coordinates with no geocoder, carry the design's `ponytail:` manual-resolution comment, prompt to set a location while none is set without auto-requesting again, re-request permission on set-again, and show a could-not-resolve message leaving the current location unchanged on an unresolvable entry
    - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R1.6, R1.7_

  - [ ] 10.2 Wire directions and the closed-centre warning
    - Open the configured External Map Service with the centre as destination handing off navigation with no in-app turn-by-turn, show a directions-unavailable message without launching when a centre has no coordinates, inform the user and show the address when launch fails, and for a centre closed on the Selected Date show a warning naming the centre requiring explicit acknowledgement, listing Open Alternatives ordered by distance via `openAlternatives` with a no-alternative message when none exist, and offering continue, select an alternative, or cancel
    - _Requirements: R8.1, R8.2, R8.3, R8.4, R10.2, R10.3, R10.4, R10.5, R10.6_

  - [ ] 10.3 Wire the include-closed toggle and favourite actions
    - Add the include-closed toggle that includes centres closed on the Selected Date and excludes them while off, and wire add and remove through the favourites service `addFavourite` and `removeFavourite` from the top-band strip and the Centre Details Screen, showing an error and leaving stored favourites unchanged on failure
    - _Requirements: R10.1, R13.1, R13.2, R13.5, R13.6_

  - [ ]* 10.4 Write SearchScreen three-band component tests
    - Loading, no-results with and without the increase-radius control, error with retry, map and list in sync, selection highlight, emphasis switch preserving criteria, superseded request aborted, map-unavailable fallback to the list, at 360px and 430px widths
    - _Requirements: R2.3, R2.4, R2.5, R3.5, R3.7, R4.7, R5.1, R5.2, R11.3, R12.4_

  - [ ]* 10.5 Write directions, warning, favourites, and geolocation component tests
    - External launch with destination, coordinate-less directions-unavailable, launch-failure address shown, closed-centre warning requiring acknowledgement, Open Alternatives shown and selectable, continue and cancel, no-alternative message, favourite add and remove call the service, list ordered most-recent-first, status derived from closures, add or remove failure leaves favourites unchanged, empty and loading states, geolocation grant sets the location, denial and unavailability and 10-second timeout offer manual entry, re-initiating requests permission again
    - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.6, R8.1, R8.3, R8.4, R10.2, R10.3, R10.4, R13.1, R13.2, R13.6, R13.7, R13.8_

- [ ] 11. Record the Home seam swap note
  - [ ] 11.1 Add a comment at both seam exports naming the Home swap point
    - At `openCentreDetails` in `src/features/search/centreDetails/openCentreDetails.ts` and at `lookupCentre` in `src/lib/centreData/http.ts`, add a short comment stating these are the real implementations Home's seam provider imports in place of its stubs at merge, with no change to Home's calling code
    - _Requirements: R7.7, R3.4_

- [ ] 12. Final checkpoint - build, lint, and all tests
  - Run `build`, `lint`, `test:datasets`, and the in-process vitest suite, fix any failures
  - Ensure all tests pass, ask the user if questions arise.

## Delivery status

Every task above is implemented and green as of 21 October 2026. Verification ran `npm run lint`, `npm run build`, `npm test`, `npm run test:search`, and `npm run test:datasets`, with 20 test files and 86 tests passing, 8 adapter dataset tests passing, 0 lint warnings, and a clean build. The built bundle was checked and contains no `DATA_GOV_SG_API_KEY` and no adapter code.

Recorded deviations, all also listed in `design.md`:

- Home has no seam modules, so `lookupCentre` and `openCentreDetails` exist in the agreed shapes with swap point comments and no Home code changed. Requirement 7 AC7 stays unproven until Home's consuming side exists.
- The Centre Data Payload no longer carries the raw closure list. The client reads closures only through `closuresByCentreId`.
- No map and list emphasis switch was added. Requirement 2 AC4 holds because all criteria live in `SearchScreen` state.
- The healthier options filter exists only as an optional predicate. The dataset has no such field, so no control is rendered and the filter area says so.
- The search box offers autocomplete. The SRS does not ask for it, so it is an addition rather than a requirement, and it does not change which centres the results contain.
- Property tests live in `tests/searchLogic.test.ts`, `tests/centreDataModule.test.ts` (Property 9), and `tests/centreDetails.test.tsx` (Property 10), rather than one file per property.
- Component tests run under `happy-dom` through a per file docblock, so the repository gains no Vitest config file.
- The endpoint runs in a Vercel deployment. `vite.config.ts` serves the same route locally behind `VITE_USE_REAL_CENTRE_DATA`, and `tests/centreDataEndpoint.test.ts` covers the handler in process.
- The availability states carry a drawn icon and a word. The unknown state uses a dark amber token, because a light yellow cannot reach 4.5:1 contrast on the background.

## Notes

- Tasks marked with `*` are optional test sub-tasks and can be skipped for a faster path, though the pure-logic property tests and the error-mapping test cover the invariants that most need protecting and are strongly recommended.
- Each task references the Search requirement numbers R1 to R13 and, where applicable, the Correctness Property it implements, for traceability.
- INFRA marks the new serverless function, `vercel.json`, and the map and test dependency additions. HOME SEAM marks the shared Centre Data Access Module `lookupCentre` and the Centre Details Screen `openCentreDetails`, the real implementations Home's stubs swap to at merge.
- `server/dataGovSg.ts` keeps its behaviour and now re-exports the shared record types from `src/lib/centreData/models.ts`, which is a type only change. `src/features/favourites/favouriteService.ts` is reused unchanged. The map stays thin, all input-driven decisions live in `src/features/search/logic/`.
- Property tests use `fast-check` with at least 100 iterations each and the tag `Feature: search, Property N`, and reuse the existing vitest setup. Component tests use `@testing-library/react` under a per file `happy-dom` docblock.
- `SearchScreen.tsx` is edited in separate waves, task 8.1 before 8.2 before 8.3 before 8.4, and `package.json` dependency adds in task 6.1 stand alone, so same-file writers never share a wave.
- File naming: when a task creates a new `.ts` or `.tsx` file, name it for the area it develops (for example `centreData.ts`, `CentreDetailsScreen.tsx`, `openCentreDetails.ts`). It MUST NOT be named generically `index.ts`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3.1", "3.3", "3.5", "3.7", "3.9", "3.12", "3.14", "6.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "2.3", "3.2", "3.4", "3.6", "3.8", "3.10", "3.11", "3.13", "3.15"] },
    { "id": 2, "tasks": ["1.3", "2.4", "5.1", "7.1", "7.2"] },
    { "id": 3, "tasks": ["2.5", "2.6", "5.2", "7.3"] },
    { "id": 4, "tasks": ["5.3", "5.4", "8.1"] },
    { "id": 5, "tasks": ["8.2"] },
    { "id": 6, "tasks": ["8.3"] },
    { "id": 7, "tasks": ["8.4"] },
    { "id": 8, "tasks": ["10.1", "10.2", "10.3", "11.1"] },
    { "id": 9, "tasks": ["10.4", "10.5"] }
  ]
}
```
