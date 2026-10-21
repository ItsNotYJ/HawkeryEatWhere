# Requirements Document

## Introduction

The **search** feature is the second of five feature specs that build on the completed **foundation** spec (`.kiro/specs/foundation/`). It delivers hawker-centre discovery: setting a search location, finding Centres on a compact map and in a list, searching, filtering, sorting, viewing Centre details, getting directions, requesting a Centre suggestion, seeing scheduled closures, and managing Favourites. It is the Search tab inside the foundation **App Shell**, reached through the foundation **Bottom Navigation**.

HawkeryEatWhere is a student-project, responsive, mobile-first web application and is **not** affiliated with the Singapore Government. Centre and Closure data come from data.gov.sg datasets through the foundation data.gov.sg Adapter. No real money and no official CDC value is involved anywhere in this spec.

### Dependency on foundation

Search reuses foundation decisions and does not redefine them. It depends on and consumes, without re-implementing:

- The App Shell plus Bottom Navigation that host feature screens (foundation R11; NFR-COM-01).
- The per-user ownership model and Firestore Security Rules (foundation R6, R7; NFR-SEC-03, NFR-SEC-04).
- The existing favourites service `src/features/favourites/favouriteService.ts` (`addFavourite`, `removeFavourite`, `listFavourites`) (foundation R6).
- The data.gov.sg Adapter `server/dataGovSg.ts` and its models `CentreRecord`, `ClosureRecord`, `ClosurePeriod`, `DatasetSource`, and the functions `fetchCentres`, `fetchClosures`, `closuresByCentreId`, plus the typed `DataGovSgError` kinds `unavailable`, `rate_limited`, `invalid_data` (foundation R10; NFR-REL-04, NFR-MAI-01, NFR-MAI-02, FR-DIS-13, FR-CLO-01).
- Design tokens, the accessibility baseline (4.5:1 / 3:1 large-text contrast, 44x44 touch targets, non-color cues), the loading/feedback pattern (foundation R12, R13, R14; NFR-ACC-01/02/03, NFR-USA-03, NFR-PER-03).
- The standalone-development-via-stubs / provider pattern for swapping a stub implementation for a real one without changing caller code (foundation R9; NFR-TES-01, NFR-MAI-02).

### Ownership this spec takes (seams Home depends on)

Search **owns and builds** two things that the **home** spec declared as consuming seams and backs today with Home-provided stubs. At merge, Home's seams are backed by these real implementations with no change to Home code against the agreed seam shapes.

1. **The shared Centre Details Screen** (SRS UC-03). Search owns, builds, and renders it. It is the real implementation of the seam Home consumes as `CentreDetailsSeam.openCentreDetails(centreId)` (home design). See Requirement 7.
2. **The Centre Data Endpoint and shared client-side centre data access module.** A Vercel serverless function wraps the existing `server/dataGovSg.ts` Adapter and serves Centre and Closure records to the client over HTTPS; the browser never calls data.gov.sg directly and the `DATA_GOV_SG_API_KEY` stays server-side only (foundation R10 AC5; NFR-MAI-01/02; SRS 3.3.4). This endpoint and its client access module are the real implementation of the seam Home consumes as `CentreLookupSeam.lookupCentre(centreId): Promise<CentreRecord | null>` (home design). See Requirement 3.

Both Search and Home read Centre and Closure records only through this shared client-side centre data access module. Where a requirement in this document owns a seam that Home consumes, it is marked **(owns Home seam)**.

### Confirmed product decisions encoded here

- **Map tile provider: MapTiler Cloud only.** The map uses Leaflet with MapTiler Cloud tiles only, as the SRS names (SRS 3.3.5). The MapTiler key is a frontend key restricted to authorized origins (SRS 3.4). The required MapTiler Cloud attribution and the underlying OpenStreetMap data-source attribution are displayed. If the MapTiler tile service is unavailable, the System informs the user the base map is unavailable and keeps Centre information accessible through the list view. See Requirement 12.
- **Three-band Search screen layout.** The Search screen inside the App Shell is three vertical bands: a top band with the search bar and the user's favourited Centres below it, a middle band with a small (compact, roughly one-third screen height) Leaflet map container, and a bottom band with a compact scrollable list of retrieved Centres. Band proportions are approximate and refined during design; all three bands remain usable at 360px to 430px widths (foundation R11; NFR-COM-01). See Requirement 11.
- **Vercel serverless data path.** The real Centre/Closure data path is a Vercel serverless function wrapping the Adapter. See Requirement 3.

### Out of scope (dropped for this cycle)

- Elderly Mode (SRS FR-SET, UC-09).
- All notifications, including closure-notification preferences (SRS FR-CLO-08, FR-CLO-09) and the related use cases UC-24, UC-40. Favourites exist in this spec, but no notification toggle is added.
- Offline support and PWA offline behavior.
- The "healthier options" filter does **not** fabricate data: where the dataset does not populate a healthier-options field, that filter degrades gracefully rather than inventing availability. See Requirement 5.

### Cross-feature notes

- The closed-centre directions warning requires an **Open Alternatives** computation (nearby Centres not recorded as closed on the selected date, ordered by distance), owned here. See Requirement 10.
- Favourites management (add / remove / list with status) lives here in Search; Home only displays Favourites read-only. The Favourites shown in the Search top band and the Favourite action on the Centre Details Screen both use the existing favourites service. See Requirement 13.
- Privacy: Search requests device location only when discovery needs it and allows manual fallback. Discarding raw check-in coordinates is a trails concern, not a Search concern.

The SRS (Lab2) with FR-* / NFR-* IDs is the authoritative product contract. Each acceptance criterion traces to SRS IDs and reused foundation R-numbers.

### Values to confirm with the team

The following values are team-confirmed defaults. They remain configurable but these are the agreed starting values.

- The device geolocation request resolve wait is 10 seconds (Requirement 1).
- The Search Radius default is 8 km, the radius step is 2 km, and the maximum Search Radius is 40 km (Requirement 5).
- The closing-soon window default is 7 days, within a configurable range of 1 to 7 days (Requirement 9).

## Glossary

Terms are reused from foundation and the SRS where defined; Search-scoped definitions and new terms are below.

- **System**: The HawkeryEatWhere application as a whole (foundation Glossary).
- **Registered User**: A person who holds Firebase Authentication credentials and an authenticated session (foundation Glossary).
- **App Shell**: The authenticated layout (`HomeScreen`) that hosts feature screens and the Bottom Navigation (foundation Glossary).
- **Bottom Navigation**: The persistent navigation bar within the App Shell that switches between Home, Search, Scan QR, Rewards, and Trails (foundation Glossary).
- **Search Screen**: The screen rendered as the Search tab inside the App Shell, laid out as three vertical bands (search bar plus Favourites, compact map, Centre list). Defined by this spec.
- **Centre**: An internal model of a hawker centre mapped by the data.gov.sg Adapter (`CentreRecord`), with fields including id, name, address, postalCode, latitude, longitude, centreType, stallCount, status, and photoUrl (foundation Glossary; `server/dataGovSg.ts`).
- **Closure Record**: An internal model of a Centre's scheduled closure periods mapped by the Adapter (`ClosureRecord`), each period having a start date, an end date (either may be absent), a reason, and remarks (foundation Glossary; `server/dataGovSg.ts`).
- **Favourite**: A saved record `{ centreId, savedAt }` owned by a Registered User, stored at `users/{uid}/favourites/{centreId}` (foundation favourites service).
- **Centre Details Screen**: The shared screen that shows the available details for one Centre, **owned and built by this spec** (SRS UC-03). Home consumes it as a shared screen.
- **Search Location**: The geographic point used as the origin for discovery, obtained from device geolocation when granted, or entered manually by the Registered User as a postal code or area when geolocation is denied or unavailable.
- **Search Radius**: The maximum distance from the Search Location within which Centres are included in discovery results. The Registered User may increase it to widen results.
- **Selected Date**: The calendar date the Registered User selects for evaluating a Centre's scheduled availability (open, closing soon, or closed). Defaults to the current date.
- **Scheduled Availability**: A Centre's status for the Selected Date derived from its Closure Record periods: open, closing soon, or closed. Derived only from complete, confirmed periods (foundation R10 AC4).
- **Open Alternative**: A Centre within the current Search Radius that is not recorded as closed on the Selected Date, offered when the Registered User requests directions to a Centre that is closed on the Selected Date, ordered by distance from the closed Centre.
- **Centre Data Endpoint**: The Vercel serverless function that wraps the data.gov.sg Adapter (`fetchCentres`, `fetchClosures`, `closuresByCentreId`) and serves Centre and Closure records to the client over HTTPS, keeping the `DATA_GOV_SG_API_KEY` server-side only. The real implementation of the Centre lookup seam Home consumes.
- **Centre Data Access Module**: The shared client-side module through which both Search and Home read Centre and Closure records from the Centre Data Endpoint. The browser never calls data.gov.sg directly.
- **External Map Service**: The configured external map application to which directions are handed off; the System does not provide in-app turn-by-turn navigation.

## Requirements

### Requirement 1: Set Search Location

**User Story:** As a Registered User, I want to set my search location by device location or by entering a postal code or area, so that discovery is centred where I want to look.

Traces to: SRS FR-DIS-01, FR-DIS-02; UC-02; foundation privacy (request location only when needed).

#### Acceptance Criteria

1. WHEN the Registered User opens discovery on the Search Screen, THE System SHALL request device geolocation permission once for the current authenticated session and SHALL wait at most 10 seconds for the geolocation request to resolve. (FR-DIS-01, UC-02)
2. WHEN the Registered User grants device geolocation permission, THE System SHALL set the Search Location to the device location and use the Search Location as the origin for discovery. (FR-DIS-01, UC-02)
3. IF the device geolocation request does not resolve within 10 seconds, THEN THE System SHALL fall back to manual entry of a 6-digit Singapore postal code or an area as the Search Location. (FR-DIS-02, UC-02 A1)
4. IF the Registered User denies device geolocation permission or device geolocation is unavailable, THEN THE System SHALL allow the Registered User to enter a 6-digit Singapore postal code or an area as the Search Location, and SHALL use the entered Search Location as the origin for discovery. (FR-DIS-02, UC-02 A1)
5. WHILE a Search Location has not been set, THE System SHALL request neither device geolocation again automatically nor present discovery results, and SHALL prompt the Registered User to set a Search Location. (FR-DIS-02, foundation privacy)
6. WHEN the Registered User initiates setting the Search Location again, THE System SHALL request device geolocation permission again. (FR-DIS-01, foundation privacy)
7. IF the Registered User enters a 6-digit Singapore postal code or area that cannot be resolved to a location, THEN THE System SHALL display a message that the entered location could not be resolved and SHALL leave the current Search Location unchanged. (FR-DIS-02, NFR-USA-03)

### Requirement 2: Discover Centres on Map and List

**User Story:** As a Registered User, I want to see nearby hawker centres on a map and in a list, so that I can discover centres around my search location.

Traces to: SRS FR-DIS-03, FR-DIS-04; UC-01; foundation R10 (Centre models), R11 (App Shell).

#### Acceptance Criteria

1. WHEN a Search Location is set, THE System SHALL retrieve Centres through the Centre Data Access Module and display those Centres whose straight-line distance from the Search Location is less than or equal to the current Search Radius as markers on the compact Leaflet map in the middle band. (FR-DIS-03, UC-01)
2. WHEN a Search Location is set, THE System SHALL display the Centres within the current Search Radius in the scrollable Centre list in the bottom band. (FR-DIS-04, UC-01)
3. THE System SHALL represent the same set of discovered Centres in both the map markers and the Centre list for the current search criteria. (FR-DIS-03, FR-DIS-04)
4. WHEN the Registered User switches between emphasizing the map and the Centre list, THE System SHALL preserve the current Search Location, Search Radius, search text, filters, and sort order. (FR-DIS-03, FR-DIS-04)
5. WHEN the Registered User selects a Centre marker on the map or a Centre entry in the list, THE System SHALL make the selected Centre observable through a visible highlight on both the map marker and the list entry. (FR-DIS-03, FR-DIS-04)

### Requirement 3: Centre Data Endpoint and Access Module

**User Story:** As a developer, I want a single server-side data path and shared client module for Centre and Closure records, so that the browser never calls data.gov.sg directly and the API key stays secret.

Traces to: SRS 3.3.4; foundation R10 AC5, NFR-MAI-01, NFR-MAI-02, NFR-REL-04; FR-DIS-13, FR-CLO-01. **(owns Home seam: `CentreLookupSeam.lookupCentre`)**

#### Acceptance Criteria

1. THE System SHALL serve Centre and Closure records to the client through the Centre Data Endpoint, a Vercel serverless function that wraps the data.gov.sg Adapter functions `fetchCentres`, `fetchClosures`, and `closuresByCentreId`. (SRS 3.3.4, foundation R10)
2. THE System SHALL confine all calls to data.gov.sg to the Centre Data Endpoint such that no browser code calls data.gov.sg directly and the `DATA_GOV_SG_API_KEY` is read only server-side. (foundation R10 AC5, NFR-MAI-01, SRS 3.4)
3. THE System SHALL provide a Centre Data Access Module that both Search and Home use to read Centre and Closure records from the Centre Data Endpoint over HTTPS. (NFR-MAI-02, foundation R9)
4. WHEN the Registered User requests the details of one Centre by its stable Centre id, THE Centre Data Access Module SHALL resolve that id to its Centre record, or resolve it to no record when the Centre is unavailable, satisfying the Centre lookup seam that Home consumes. (foundation R9, NFR-MAI-02)
5. IF the Centre Data Endpoint fails, THEN THE System SHALL surface the Adapter error kind that occurred (one of unavailable, rate_limited, or invalid_data) and SHALL offer a retry action that re-issues the same request. (NFR-REL-04, foundation R10 AC2, AC3)
6. IF current Centre or Closure data cannot be retrieved, THEN THE System SHALL label the data unavailable and SHALL NOT present stale or unverified availability as current. (NFR-REL-04, FR-DIS-13, FR-CLO-01)
7. IF the Centre Data Endpoint has not responded within 3 seconds, THEN THE System SHALL display a loading indicator in the Centre list until the response completes or fails, and the retry action SHALL re-issue the same single request. (NFR-PER-03, NFR-REL-04)
8. WHERE the Centre Data Endpoint is not yet deployed, THE System SHALL allow a stub implementation of the Centre Data Access Module to back the same interface and SHALL allow the stub to be swapped for the real endpoint without changing calling-feature code. (foundation R9, NFR-TES-01, NFR-MAI-02)

### Requirement 4: Search, Filter, and Sort Centres

**User Story:** As a Registered User, I want to search, filter, and sort the discovered centres, so that I can narrow results to what I want.

Traces to: SRS FR-DIS-05, FR-DIS-06, FR-DIS-07; NFR-PER-02.

#### Acceptance Criteria

1. WHEN the Registered User enters a search term, THE System SHALL restrict displayed Centres to those whose name, postal code, or area contains the trimmed search term as a case-insensitive substring. (FR-DIS-05)
2. WHEN the Registered User applies a filter by centre type, scheduled availability, or distance, THE System SHALL restrict displayed Centres to those matching the applied filter. (FR-DIS-06)
3. WHERE the data.gov.sg dataset does not populate a healthier-options field for a Centre, THE System SHALL degrade the healthier-options filter gracefully by not fabricating a healthier-options value and SHALL make the absence explicit rather than presenting a Centre as having or lacking healthier options. (FR-DIS-06, context.md do-not-invent-data)
4. WHEN the Registered User selects a sort order of distance, centre name, or number of stalls, THE System SHALL order the displayed Centres by the selected sort order. (FR-DIS-07)
5. WHEN the Registered User submits a search, filter, or sort change, THE System SHALL update the displayed Centres within 5 seconds under a stable network. (NFR-PER-02)
6. WHEN the Registered User changes search, filter, or sort criteria, THE System SHALL apply the change to both the map markers and the Centre list consistently. (FR-DIS-05, FR-DIS-06, FR-DIS-07)
7. WHEN the Registered User changes search, filter, or sort criteria while a prior discovery request is still in flight, THE System SHALL discard the superseded in-flight request so that only results for the latest criteria render. (NFR-PER-02, FR-DIS-05)

### Requirement 5: No Results and Radius Expansion

**User Story:** As a Registered User, I want a clear message when no centres match and a way to widen my search, so that I am not left with an empty screen.

Traces to: SRS FR-DIS-08, FR-DIS-09.

#### Acceptance Criteria

1. IF zero Centres match the current Search Location, Search Radius, search term, and filters, THEN THE System SHALL display an explicit no-results message and SHALL display no Centre markers and no Centre list entries. (FR-DIS-08)
2. WHILE a no-results state is shown and the Search Radius is below the maximum Search Radius, THE System SHALL present a control to increase the Search Radius by one radius step. (FR-DIS-09)
3. WHEN the Registered User increases the Search Radius, THE System SHALL re-run discovery with the increased Search Radius and the unchanged Search Location, search term, filters, and sort order. (FR-DIS-09)
4. WHEN discovery re-runs with an increased Search Radius and one or more Centres match, THE System SHALL replace the no-results message with the matching Centres on the map and in the list. (FR-DIS-09)
5. WHILE the Search Radius is at the maximum Search Radius, THE System SHALL disable the increase-radius control so that expansion is bounded and not infinite. (FR-DIS-09)

NOTE: The team-confirmed defaults are a Search Radius default of 8 km, a radius step of 2 km, and a maximum Search Radius of 40 km. These remain configurable. See the "Values to confirm with the team" note in the Introduction.

### Requirement 6: Centre Suggestion

**User Story:** As a Registered User, I want the app to suggest a centre near me that is open, so that I can decide quickly without comparing a whole list.

Traces to: SRS FR-DIS-12; UC-05; FR-CLO-04 (exclude closed by default).

#### Acceptance Criteria

1. WHEN the Registered User requests a Centre suggestion, THE System SHALL set the Selected Date to the current date when no Selected Date is set and SHALL suggest exactly one Centre within the current Search Radius that is not recorded as closed on the Selected Date. (FR-DIS-12, UC-05)
2. WHEN the Registered User requests another suggestion, THE System SHALL suggest a different open Centre within the current Search Radius that is not recorded as closed on the Selected Date and that has not already been shown in the current suggestion sequence. (FR-DIS-12, UC-05)
3. THE System SHALL exclude Centres recorded as closed on the Selected Date from Centre suggestions. (FR-CLO-04)
4. IF no Centre within the current Search Radius is open on the Selected Date, THEN THE System SHALL display a message that no open Centre is available to suggest within the current Search Radius. (FR-DIS-12, FR-CLO-04)
5. IF no further distinct open Centre remains within the current Search Radius for another suggestion, THEN THE System SHALL inform the Registered User that no further open Centre is available to suggest and SHALL allow the suggestion sequence to restart. (FR-DIS-12, FR-CLO-04)

### Requirement 7: Centre Details Screen

**User Story:** As a Registered User, I want a detail screen for a selected centre, so that I can see its information, closures, and get directions.

Traces to: SRS FR-DIS-10, FR-DIS-13, FR-CLO-03; UC-03, UC-04; foundation R9, R10, R13, R14. **(owns Home seam: `CentreDetailsSeam.openCentreDetails`)**

#### Acceptance Criteria

1. WHEN the Registered User activates a Centre from the map, the Centre list, a Favourite, or a suggestion, THE System SHALL open the shared Centre Details Screen for that Centre. (FR-DIS-10, UC-03)
2. WHEN the Centre Details Screen is shown, THE System SHALL display the selected Centre's available details: name, address, centre type, stall count, photograph, and distance from the Search Location. (FR-DIS-10, UC-03)
3. IF an optional Centre detail field (address, stall count, photograph, or distance) is unavailable, THEN THE System SHALL render the Centre Details Screen without that field and SHALL NOT display a fabricated value in its place. (FR-DIS-10, UC-03 A1)
4. WHEN the Centre Details Screen is shown, THE System SHALL display the selected Centre's scheduled closure information for the Selected Date, including each closure period's start date, end date, and reason. (FR-CLO-03, UC-04)
5. WHEN the Centre Details Screen presents Centre or closure information, THE System SHALL identify the data source and the publisher's last-updated time. (FR-DIS-13, UC-04, foundation R10 AC6)
6. THE Centre Details Screen SHALL present a directions action and a Favourite action for the selected Centre. (FR-DIS-11, FR-FAV-01)
7. WHERE Home consumes the Centre Details Screen through the shared-screen seam, THE System SHALL open this Centre Details Screen as the real implementation of that seam without requiring a change to Home's calling code. (foundation R9, NFR-MAI-02)
8. IF opening the Centre Details Screen for a Centre fails or the Centre is unavailable, THEN THE System SHALL display an error that the Centre details could not be opened and SHALL return the Registered User to the prior screen. (FR-DIS-10, NFR-REL-04)

### Requirement 8: Directions to a Centre

**User Story:** As a Registered User, I want to get directions to a centre through an external map service, so that I can navigate there.

Traces to: SRS FR-DIS-11; UC-06.

#### Acceptance Criteria

1. WHEN the Registered User selects the directions action for a Centre, THE System SHALL open the configured External Map Service with that Centre as the destination. (FR-DIS-11, UC-06)
2. THE System SHALL hand off navigation to the External Map Service and SHALL NOT provide in-app turn-by-turn navigation. (FR-DIS-11, UC-06)
3. IF a Centre has no coordinates available for a destination, THEN THE System SHALL display a message that directions are unavailable for that Centre and SHALL NOT open the External Map Service. (FR-DIS-11)
4. IF the External Map Service fails to launch, THEN THE System SHALL inform the Registered User that the map could not be opened and SHALL display the Centre's address so that the Registered User can use the address elsewhere. (FR-DIS-11, NFR-REL-04)

### Requirement 9: Scheduled Closures in Discovery and Details

**User Story:** As a Registered User, I want to see whether a centre is open, closing soon, or closed for a date I choose, so that I do not travel to a closed centre.

Traces to: SRS FR-CLO-01, FR-CLO-02, FR-CLO-03; UC-04; foundation R10 AC4.

#### Acceptance Criteria

1. THE System SHALL retrieve Closure Records through the Centre Data Access Module and associate each Closure Record with a Centre by the Adapter's unique postal-code match (`closuresByCentreId`). (FR-CLO-01, foundation R10)
2. WHEN discovery evaluates Scheduled Availability and no Selected Date is set, THE System SHALL default the Selected Date to the current date. (FR-CLO-02, UC-04)
3. WHEN the Registered User selects a date, THE System SHALL set that date as the Selected Date and SHALL evaluate each Centre's Scheduled Availability for the Selected Date. (FR-CLO-02, UC-04)
4. THE System SHALL label a Centre as closing soon for the Selected Date when a confirmed closure period's start date falls within the closing-soon window, a configurable number of days from 1 to 7 with a default of 7 days, measured forward from the Selected Date. (FR-CLO-02, FR-CLO-03)
5. THE System SHALL label each Centre's Scheduled Availability for the Selected Date as open, closing soon, or closed, using a non-color cue in addition to any color. (FR-CLO-02, FR-CLO-03, foundation R13)
6. THE System SHALL derive Scheduled Availability only from Closure Record periods that have both a start date and an end date, and SHALL treat Centre and Closure data fetched more than 24 hours earlier, measured by the publisher's last-updated time, as stale and SHALL NOT present an unconfirmed or stale period as a current availability determination. (FR-CLO-01, foundation R10 AC4)
7. WHEN a Centre is labeled closed or closing soon for the Selected Date, THE System SHALL display the applicable closure period's start date, end date, and reason. (FR-CLO-03, UC-04)
8. WHEN closure information is displayed, THE System SHALL identify the data source and the publisher's last-updated time. (FR-DIS-13, UC-04, foundation R10 AC6)

### Requirement 10: Include Closed Centres and Closed-Centre Directions Warning

**User Story:** As a Registered User, I want to optionally include closed centres and be warned before I get directions to a closed one, with open alternatives offered, so that I stay in control without being blocked.

Traces to: SRS FR-CLO-05, FR-CLO-06, FR-CLO-07; UC-06, UC-07, UC-08; context.md FR-CLO guidance (warn, do not block).

#### Acceptance Criteria

1. THE System SHALL provide a toggle to include Centres recorded as closed on the Selected Date in discovery results, and SHALL exclude closed Centres from discovery results while the toggle is off. (FR-CLO-05)
2. WHEN the Registered User requests directions to a Centre that is recorded as closed on the Selected Date, THE System SHALL display a warning that identifies the specific closed Centre by name and SHALL require explicit acknowledgement from the Registered User before opening the External Map Service. (FR-CLO-06, UC-06)
3. WHEN the closed-centre warning is shown, THE System SHALL display Open Alternatives, Centres within the current Search Radius not recorded as closed on the Selected Date, ordered by distance from the closed Centre. (FR-CLO-07, UC-07, UC-08)
4. WHEN the closed-centre warning is shown, THE System SHALL allow the Registered User to continue to the External Map Service for the closed Centre, select an Open Alternative, or cancel. (FR-CLO-06, FR-CLO-07, UC-06)
5. IF the Registered User chooses to continue after the closed-centre warning, THEN THE System SHALL open the External Map Service with the closed Centre as the destination. (FR-CLO-06, context.md: do not block directions)
6. IF no Open Alternative exists within the current Search Radius, THEN THE System SHALL state that no open alternative is available within the current Search Radius while still allowing the Registered User to continue or cancel. (FR-CLO-07, UC-08)

### Requirement 11: Three-Band Search Screen Layout

**User Story:** As a Registered User on a phone, I want the search bar and favourites, a compact map, and a centre list arranged in clear bands, so that I can discover centres on a small screen.

Traces to: SRS 3.3.5; NFR-COM-01; foundation R11, R13.

#### Acceptance Criteria

1. THE Search Screen SHALL present three vertical bands within the App Shell: a top band containing the search bar with the Registered User's favourited Centres listed below it, a middle band containing a compact Leaflet map, and a bottom band containing a scrollable list of retrieved Centres. (SRS 3.3.5, foundation R11)
2. THE Search Screen SHALL size the middle map band between 28 and 38 percent of the screen height, as a compact map rather than a full-screen map. The exact proportion within this range is refined during design. (SRS 3.3.5)
3. THE Search Screen SHALL present a usable layout across viewport widths from 360px to 430px, where usable means no horizontal scrolling and no clipped essential content in any of the three bands. (NFR-COM-01, foundation R11)
4. THE Search Screen SHALL keep the bottom-band Centre list independently scrollable while the top band and middle map band remain visible. (SRS 3.3.5, NFR-COM-01)

### Requirement 12: Map Tiles and Attribution

**User Story:** As a Registered User, I want a working base map with proper attribution and a graceful fallback, so that I can see centres on a map and still use the app if the map fails.

Traces to: SRS 3.3.5, 3.4; FR-DIS-03; foundation R10 context, NFR-REL-04.

#### Acceptance Criteria

1. THE System SHALL render the base map using Leaflet with MapTiler Cloud tiles only. (SRS 3.3.5)
2. THE System SHALL display the attribution required by MapTiler Cloud and the attribution for the underlying OpenStreetMap data source whenever the map is shown. (SRS 3.3.5)
3. THE System SHALL use an origin-restricted MapTiler frontend key for MapTiler Cloud tile requests. (SRS 3.4)
4. IF the MapTiler Cloud tile service is unavailable, THEN THE System SHALL within 3 seconds inform the Registered User that the base map is unavailable and SHALL keep Centre information accessible through the Centre list. (SRS 3.3.5, NFR-REL-04)

### Requirement 13: Favourites Management

**User Story:** As a Registered User, I want to add and remove favourites and see my saved centres with their status, so that I can keep and return to the centres I care about.

Traces to: SRS FR-FAV-01, FR-FAV-02, FR-FAV-03, FR-FAV-04; UC-39; foundation R6, R14.

#### Acceptance Criteria

1. WHEN the Registered User adds a Centre to Favourites, THE System SHALL save a Favourite for that Centre through the favourites service `addFavourite` owned by the authenticated Firebase uid. (FR-FAV-01, UC-39, foundation R6)
2. WHEN the Registered User removes a Centre from Favourites, THE System SHALL delete that Favourite through the favourites service `removeFavourite` owned by the authenticated Firebase uid. (FR-FAV-02, UC-39, foundation R6)
3. THE System SHALL list the Registered User's saved Centres in the Search Screen top band using the favourites service `listFavourites`, ordered by each Favourite's saved timestamp with the most recent saved first, consistent with Home, resolving each saved `centreId` to its Centre record through the Centre Data Access Module. (FR-FAV-03, UC-39, foundation R10)
4. THE System SHALL display, for each listed Favourite, that Centre's Scheduled Availability for the Selected Date derived from Closure data through the Centre Data Access Module, not from the saved Favourite document. (FR-FAV-03, FR-FAV-04, foundation note)
5. WHEN the Registered User uses the Favourite action on the Centre Details Screen, THE System SHALL add or remove that Centre's Favourite through the same favourites service used by the top-band Favourites list. (FR-FAV-01, FR-FAV-02)
6. IF adding or removing a Favourite fails, THEN THE System SHALL display an error and SHALL leave the stored Favourites unchanged. (FR-FAV-01, FR-FAV-02, foundation R14)
7. IF the Registered User has no Favourites, THEN THE System SHALL display a message in the Search Screen top band that no centres are saved and SHALL display no Favourite entries. (FR-FAV-03, NFR-USA-03)
8. IF the Favourites list or its Centre records have not loaded within 3 seconds, THEN THE System SHALL display a loading indicator until the load completes or fails. (NFR-PER-03, foundation R14)
