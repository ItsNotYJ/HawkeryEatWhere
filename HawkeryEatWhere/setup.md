# HawkeryEatWhere setup

The React application lives in this folder. Firebase Authentication handles identity. Firestore stores user profiles and favourite centre IDs.

## Run locally

```sh
npm install
npm run dev
```

Copy the Web app configuration into `.env.local`. Vite reads `VITE_` variables at startup, so restart the dev server after changing them. Firebase exports `auth` and `db` as `null` until valid settings are present.

## Useful commands

```sh
npm run dev        # Start local development server
npm run lint       # Check source with Oxlint
npm run build      # Type-check and create production build
npm run preview    # Serve the production build locally
npm run test       # In process test suite, no emulator needed
npm run test:search # Search feature tests only
npm run test:datasets
npm run test:firestore
```

Component tests use `@testing-library/react` and select the DOM per file with a `// @vitest-environment happy-dom` docblock, so the repository keeps no Vitest config file.

## Search environment

The Search feature reads these values. Restart the dev server after changing any of them.

Complete six digit postal searches use MapTiler geocoding to set the search origin. The browser key must allow geocoding requests from the app origin. A missing or restricted key leaves postal lookup unavailable while centre name and area search remain usable.

Search uses OneMap Default basemap tiles through Leaflet, preserving centre pins and popup actions. The OneMap logo and SLA attribution must remain visible. Register as a OneMap developer and review the developer agreement before publishing, https://www.onemap.gov.sg/legal/termsofuse.html. Basemap requests need no token, https://www.onemap.gov.sg/apidocs/authentication.

Search starts from S570320 when device location is unavailable. The radius follows the device location when granted, or the selected centre or resolved postal code when the user searches for a new location.

| Name | Where | Purpose |
| --- | --- | --- |
| `VITE_USE_REAL_CENTRE_DATA` | `.env.local` | Set to the string `true` to read centres through the Centre Data Endpoint instead of the stub. Anything else, including `false`, keeps the in-repo stub |
| `VITE_MAPTILER_KEY` | `.env.local`, restricted to authorised origins | MapTiler postal geocoding only. OneMap basemap tiles need no key |
| `DATA_GOV_SG_API_KEY` | Vercel server environment only | Read by the adapter on the server and sent as `x-api-key`. Never put it in a `VITE_` variable |

The Centre Data Endpoint lives in `api/`. Vercel serves it in a deployment. Vite does not serve that folder on its own, so `vite.config.ts` registers a development middleware at the same route, and only when `VITE_USE_REAL_CENTRE_DATA` is the string `true`. With the flag on, local work reads live data.gov.sg records. With it off, the screen uses the in-repo stub and needs no network. `tests/centreDataEndpoint.test.ts` covers the handler in process with an injected fetcher.

The development middleware holds its response for ten minutes, so a page reload does not poll data.gov.sg again. A failed read is never cached, which matches the deployed function.

Set the Vercel project root directory to `HawkeryEatWhere/`. `vercel.json` sets the function duration, and the file name `api/centre-data.ts` sets the `/api/centre-data` route.

## Firestore data and testing

`users/{uid}` stores `displayName` and `createdAt`. The first profile uses the Firebase Authentication email as its display name. Later sign ins preserve a changed name.

`users/{uid}/favourites/{centreId}` stores `centreId` and `savedAt`. It contains no copied centre details. Centre IDs use letters, numbers, underscores, and hyphens, with a maximum of 100 characters. The server data adapter can resolve IDs into current centre details when a public data endpoint is added.

`src/features/auth/profileService.ts` creates missing profiles and provides profile reads and display name updates. `src/features/favourites/favouriteService.ts` adds, lists, and removes saved centre IDs. Both require the signed in Firebase user. Firestore Rules enforce ownership and limit profile updates to the display name. Input checks for names and centre IDs remain in the services. Protected wallet, purchase, points, progress, and voucher records reject direct client writes.

Java is needed for the Firestore emulator. The first emulator run downloads its local binary. No real Firebase project or API key is needed for these tests.

```sh
npm run test:firestore
npm run lint
npm run build
```

The test command starts temporary Authentication and Firestore emulators, runs service and Rules checks, then stops them. Tests cover first profile creation, missing profile recovery on sign in, a changed name surviving sign in, favourite add and remove, and denied cross account or protected writes. A failed test exits with a nonzero status. If ports 8080 or 9099 are in use, stop the process using those ports before retrying.

For a manual check against a configured development Firebase project, register with an email, then inspect `users/{uid}` in the Firebase console. The display name should equal the email and `createdAt` should exist. Sign out and sign in again to confirm the same profile remains. Use emulator tests for favourites and changing the display name until a feature screen calls those services. Deploy `firestore.rules` before testing real project access. Do not use production user accounts for this check.

The emulator does not change live Firebase Rules. Before deploying, review the current Rules in the Firebase console. This command replaces the live Rules for the configured project.

```sh
npm.cmd exec -- firebase deploy --only firestore:rules --project hawkeryeatwhere-sc2006
```

Do not put a data.gov.sg API key in a `VITE_` variable. Browser code exposes these values. Keep the key in the server environment. Current backend work and later phases are recorded in `memory/implementation.md`.

## Rewards persistence

Rewards always reads the signed in account from Firestore. A successful read of a missing `users/{uid}/loyalty/points` document means zero points. Registration and sign in call a trusted Function to create a zero balance document if missing. Existing balances stay unchanged.

The wallet and points history read `users/{uid}/vouchers` and `users/{uid}/pointEvents`. New accounts have empty lists. Failed server reads show an error and retry action rather than demo data. Account changes and leaving the rewards screen clear cached values.

Reward redemption always calls the trusted `redeemReward` Function through the shared provider. `VITE_USE_REAL_FUNCTIONS` still controls unfinished operations, including Scan QR purchases. The reward catalogue remains a static seed. Badges and streaks remain demo data pending their feature implementation.

The Firebase project must have the repository Firestore Rules deployed to permit owner reads. Redemption also requires the rewards Functions deployment. Local source changes do not deploy either service. Do not grant client writes to points or vouchers.

Focused wiring checks cover zero defaults, saved balances, account changes, failed reads and callable selection. Full purchase earning, deduction and voucher redemption UAT is deferred until Scan QR is implemented.

## Public data adapters

`server/dataGovSg.ts` fetches NEA centre GeoJSON and the paginated closure schedule. It returns stable centre IDs, confirmed closure date ranges, and source update times. Unconfirmed dates remain marked as such. `closuresByCentreId` links rows only when a postal code identifies one centre and one closure row. Unmatched centres keep an unknown closure status. Invalid responses and rate limits produce errors so callers can show unavailable data and offer retry.

`fetchCentres` and `fetchClosures` each return records with a source object. The source object contains the dataset page, publisher update time and fetch time. `DataGovSgError.kind` identifies unavailable service, rate limit and invalid data errors. A caller should use only closure periods with both dates when deciding whether a centre is closed.

The adapter runs only on a server. Set `DATA_GOV_SG_API_KEY` in the server environment for higher request limits. Public testing works without a key. Do not import this module into `src` or expose the key through a `VITE_` variable. No screen or deployed endpoint uses the adapter yet.

```sh
npm run test:datasets
npm run build
```

The dataset test uses mocked responses and does not call data.gov.sg. Live API checks need a server environment with network access. Run the adapters from server code when a backend endpoint is added.

## Source layout

- `src/App.tsx` — app composition entry.
- `src/features/auth/` — sign-in/account creation screen, auth methods, feature styles, and auth imagery.
- `src/features/search/` contains the map first Search screen, its nearby results, filters, saved centre panel, pin actions for favourites and directions, pure logic in `logic/`, and the Centre Details Screen in `centreDetails/`.
- `src/lib/centreData/` — the shared Centre Data Access Module. `models.ts` holds the record types, `http.ts` reads the endpoint, `stub.ts` is the local stand in, and `provider.ts` chooses between them.
- `src/lib/firebase.ts` — shared Firebase app and Authentication instance.
- `src/lib/firestore.ts` — Firestore instance, loaded only by features that use it.
- `src/lib/dates.ts` — ISO calendar date helpers used by the closure rules and the stub.
- `src/styles/global.css` — Tailwind entry point, design tokens, and global defaults.
- `server/dataGovSg.ts` — data.gov.sg adapter, server only. It re-exports the shared record types from `src/lib/centreData/models.ts`.
- `api/` — the Vercel Centre Data Endpoint. Not served by the Vite dev server.
- `vite.config.ts` — React and Tailwind Vite plugins.

Rewards initialization runs when the rewards screen loads. A rewards service outage does not block registration or sign in. Deploy initializePoints and the owner read rules before using rewards against the hosted Firebase project.

## Annual rewards and progress

Spendable points expire at the Singapore year boundary after 31 December. The current year earned total drives membership tier, so spending points does not lower the tier. The rewards screen reads badges and dining streak progress from Firestore. A verified purchase can be recorded once through `recordDiningActivity`, which awards First Bite and the 30 day Regular badge. Other badge criteria require the later purchase and trail implementations. Deploy updated rules and Functions before using these paths on a hosted project.


## GoWhere CDC location listings

Search supplements NEA centres with public GoWhere supermarket, hawker and heartland merchant listings. Budget meals use the published merchant flag. Meal menus, prices, opening hours and physical accessibility are not supplied. Individual merchant units remain separate from NEA centres even at the same address. Records without usable coordinates are omitted.

The bottom category controls select budget meals, supermarkets or hawker centres. The hawker view optionally includes CDC hawkers and heartland merchants. Merchant details link GoWhere, show publisher and retrieval dates and link the Singapore Open Data Licence. CDC listings describe external merchant acceptance only. App payments remain simulated.

The server adapter reads the two GoWhere feeds through the public paginated endpoint at /api/gowhere-data. Each page contains at most 3000 locations to stay within hosting response limits. Successful reads share a 24 hour cache per server instance. The Vercel CDN uses only the remaining cache lifetime. Refresh is demand driven after expiry, not a scheduled midnight job. Cold instances or separate CDN regions may fetch more often. No persistent Firestore dataset or cron job is required. Errors are not cached, and expired listings are not used as a fallback. An open Search screen refreshes when its retrieval expires. NEA data remains available when GoWhere fails, with a separate retry action.

GoWhere feed URLs are website implementation details and may change. If the upstream schema or URLs change, the adapter rejects the response and Search reports GoWhere unavailable. Run npm run test:search for adapter, category, source attribution and existing discovery checks.


## Map rendering and attribution

Search groups visible nearby pins into screen sized cells, with a count for crowded locations. Select a count to zoom in. Locations sharing coordinates remain selectable from a paged chooser at maximum zoom. Map groups persist when selection or popup actions change, and unselected offscreen locations do not create marker elements. The full search result count is unchanged. Nearby results show forty locations per page and wrap long merchant names without horizontal scrolling. Fresh GoWhere records are reused in memory when returning to Search, only until their existing daily expiry.

Hawker centres use a bowl icon in chilli, supermarkets a cart in pandan, budget meals a meal icon in brown, and other CDC merchants a shop icon in blue. Pin faces are 28 pixels with 44 pixel touch targets. The golden 20 pixel device location pin uses a separate map pane above location markers and popups. Details retain retrieval dates and link a separate attribution screen with dataset, licence and map service credits. OneMap logo and attribution remain on the map.


## Fullscreen discovery controls

Search uses the same fullscreen shell as QR payment. Opening Search hides the main navigation and fills the dynamic viewport height. The top left back button returns to Home and restores navigation. Categories and nearby results share a compact bottom dock. Filters sit beside the search field, and the optional CDC merchant checkbox is inside that panel. All controls retain at least 44 pixel touch targets and safe area spacing.

The map and native tile requests stop at zoom 18. Retina zoom substitution is disabled to keep high density displays within the same request ceiling. Failed tile notices track individual tiles and clear when affected tiles recover or leave the map. Network and provider errors can still occur independently of zoom.


## Location details and suggestions

Advanced search no longer includes a date input. Hawker closure checks use the current date when Search opens. Custom zoom in and zoom out controls sit above location focus and disable at zoom 18 and 11 respectively. Location details use back and bookmark icons with accessible labels, grouped visit details, closure information where supplied, source links and a persistent directions action. The taller overlay uses available screen space and keeps long content internally scrollable. Location types use sentence case. Opening hours advice directs users to their local maps before visiting.

Each category has its own suggestion action. Supermarket and budget meal suggestions use GoWhere listings within the selected radius and avoid repeats until restarted. Hawker suggestions continue using NEA centres and exclude recorded closures. Suggestions clear text and availability filters so the selected location remains visible. Unknown merchant opening hours are never treated as confirmed open.


## OneMap directions

Directions now open inside Search instead of handing off to Google Maps. This is an intentional user requested change to FR DIS 11 and UC 06. Scheduled closure warnings remain before the planner opens. Walking, cycling and driving use the official OneMap routing API, https://www.onemap.gov.sg/apidocs/routing. Public transport, voice guidance and live position tracking are outside this implementation.

The authenticated Firebase callable getOneMapRoute owns token generation and expiry handling. The client uses the same default Firebase Functions region as existing callables. It does not depend on the simulated payment service flag. NEA and GoWhere destinations both use normalized latitude and longitude. Route coordinates are sent to OneMap for calculation. Route results live only in planner memory and are discarded on close. Existing search device location caching remains scoped to the signed in browser session. The routing adapter does not store coordinates in Firestore or application logs.

An administrator must configure the existing registered OneMap account through Firebase Secret Manager. Never put the account password or access token in VITE variables, source files, or chat. Run these commands from the app directory, with the correct Firebase project selected. The CLI prompts privately for each value.

```sh
npx firebase functions:secrets:set ONEMAP_EMAIL
npx firebase functions:secrets:set ONEMAP_PASSWORD
npm --prefix functions run build
npx firebase deploy --only functions:getOneMapRoute
```

Deployment is a separate operator action. This code change does not deploy the callable or configure secrets. Firebase billing and function deployment access must already be available. Local Vite clients also call the deployed authenticated function. An undeployed or unconfigured function shows a retryable service error rather than a fabricated route.

A current device position can be reused, or the user can explicitly request a fresh position. Denied or unavailable location access has a postal code fallback using the existing MapTiler key. The discovery default at S570320 is never treated as the user starting point. Postal code origins are approximate area locations. The route preview includes travel estimates, numbered steps and a full map control. The planner shows an editable starting postal code or the granted device location, followed by a read only destination field. Tap the arrow handle or drag it vertically to hide or restore the entire planner. Enlarge opens the map across the full viewport. Its back icon or Escape restores the planner without another route request. The same golden device marker used in Search sits above route markers. The focus control below zoom centres the map on the actual device position, independently of a postal route origin. It is disabled when device location is unavailable. It is not live navigation. Confirm local access, signs and conditions before travelling.

Verification covers request validation, authenticated callable guards, official geometry parsing, token reuse and refresh, upstream errors, postal origins, stale responses and closed centre continuation. Use the normal frontend test command and the functions build. Live route verification requires a deployed callable and configured OneMap secrets.


## Checkout validation and payment animations

Checkout uses a fixed internal 1000 SGD cap and earns 1.5 Hawker Points per dollar, rounded down once per purchase. Invalid amounts or payment allocations disable the confirmation slider. Enabling CDC reveals the exact amount input below the switch. Existing receipts and points are preserved.

The supplied loading, success and failure JSON animations live under src/features/qrpayment/animations and use the installed lottie web lightweight player. They are local assets and do not require a remote animation service. Run npm ci to install the locked dependency. The progress screen loads when checkout is confirmed and respects reduced motion. Success offers View receipt and failure offers a return to the saved checkout.

Deploy commitSimulatedPurchase and redeemCdcQr after building Functions to apply the shared points rate and purchase cap to both payment paths. Frontend changes alone do not update deployed Functions. Local tests use the existing demo emulator project and do not change live accounts.


## Wallet payment preferences

Wallet now opens a General tab before its two CDC voucher tabs. It saves the supported default method at users/{uid}/preferences/payment in Firestore and preselects that choice at checkout. The preference uses the configured Firebase project even when purchases use local simulation. No payment credentials are collected.

Deploy the updated Firestore Rules to allow owner reads and supported preference writes. From the frontend root, run npx firebase deploy with the intended project and only firestore rules selected. This feature does not require another Functions deployment. A failed preference read or save leaves manual checkout selection available.
