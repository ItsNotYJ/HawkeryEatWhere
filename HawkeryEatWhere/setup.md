# HawkeryEatWhere setup

The React application lives in this folder. Firebase Authentication handles identity. Firestore stores user profiles and favourite centre IDs.

## Run locally

```sh
npm install
npm run dev
```

Copy `.env.example` to `.env.development.local` and fill in the Web app configuration. Vite reads `VITE_` variables at startup, so restart the dev server after changing them. Firebase exports `auth` and `db` as `null` until valid settings are present. Use `.env.development.local` rather than `.env.local`, because Vite also loads `.env.local` during tests and its flags break tests that expect the defaults.

### Local emulators

Set `VITE_USE_EMULATORS=true` to run the app against local Firebase emulators. They use this checkout's Firestore Rules and Functions, so new backend work can be tried before anything is deployed. The app switches to the `demo-hawkeryeatwhere` project, and Firebase refuses any call from a `demo-` project to a real one. Accounts and data are throwaway and disappear when the emulators stop. Run these in two terminals.

```sh
npm --prefix functions run build
npx firebase emulators:start --only auth,firestore,functions --project demo-hawkeryeatwhere
npm run dev
```

Rebuild Functions after changing them. The emulator UI at http://127.0.0.1:4000 shows the stored records. Directions need OneMap secrets and do not work in emulator mode.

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

## Vercel branch previews

Use `bugfix/vercel-deployment` for preview testing. This checkout tracks that branch in `softwarelab3/2006-SCEA-Y1`. The Vercel project must connect to that repository to deploy pushes from the current origin. If Vercel remains connected to `ItsNotYJ/HawkeryEatWhere`, push the same branch and commit to that repository before deploying. Use these project settings.

| Setting | Value |
| --- | --- |
| Root Directory | `HawkeryEatWhere` |
| Framework Preset | `Vite` |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

Keep the production branch set to the existing release branch. Do not select `bugfix/vercel-deployment` as production when using it for preview testing. Commit and push the hosting fixes on `bugfix/vercel-deployment` to create a preview through the Git integration. Local edits are not included until committed and pushed. To deploy the latest remote commit manually, use Create Deployment in Vercel and enter `bugfix/vercel-deployment` as the Git reference. Redeploying an older deployment reuses its original source commit, so confirm that the new deployment lists the intended commit and Preview environment before testing. See [Vercel Git deployments](https://vercel.com/docs/git).

Add the variables listed in `.env.example` to the Vercel Preview environment using the configured development Firebase project values. Keep the local `.env` and `.env.local` files out of Git. Enable `VITE_USE_REAL_CENTRE_DATA` and `VITE_USE_REAL_FUNCTIONS` with the string `true` for live integration testing. Firebase Authentication and several Firestore services still need configuration when these flags are disabled. A successful static build alone does not verify those integrations.

Keep `DATA_GOV_SG_API_KEY` in the server environment. All `VITE_` values are public browser configuration. Never upload Firebase Admin credentials, service account keys, or OneMap account secrets as `VITE_` variables. Rebuild the preview after changing environment variables because Vite embeds browser values during the build. See [Vercel environment variables](https://vercel.com/docs/environment-variables).

Review Firebase Authentication authorized domains and API key website restrictions for the exact preview hostname. Add that hostname where the enabled authentication methods require it. MapTiler must allow the preview origin for postal searches. Prefer the stable branch preview hostname when configuring restricted origins.

Vercel deploys the frontend and the two handlers in `api/`. Keep shared helpers in `server/`, because Vercel treats supported files inside `api/` as separate Functions. Firebase Functions and Firestore Rules require a separate Firebase deployment. Preview builds use the Firebase project identified by their environment variables, so they can change that project's account data and simulated balances. Use development accounts and a development project for isolated testing.

Vercel compiles the API handlers separately after the Vite build. It reads the root `tsconfig.json` without following project references. The root configuration therefore includes Node types and rewrites relative TypeScript imports to JavaScript paths during emission. Keep those settings in the root configuration even though local development also has `tsconfig.node.json`. The existing `@types/node` dependency supplies the required types. See [Vercel Node runtime](https://vercel.com/docs/functions/runtimes/node-js).

Check the preview on a phone or with mobile device emulation. Desktop widths intentionally display the mobile use notice. Verify sign in, profile loading, favourites, discovery, postal search and one simulated purchase using test data. Check `/api/centre-data` and `/api/gowhere-data?page=0` for JSON responses. If either fails, inspect its Vercel Function logs. Inspect browser console errors separately for Firebase permissions, callable failures and origin restrictions. `npm run preview` serves static build output and does not run the Vercel API handlers.

### Firestore requests blocked in the browser

A Firestore Listen or Write request with `net::ERR_BLOCKED_BY_CLIENT` means the browser client blocked that request. Test the preview in a clean browser profile with extensions disabled. If using Brave, temporarily disable Shields for this site. If that resolves the error, allow Firestore requests for this site in the blocker. Do not loosen Firestore Rules to fix a browser block. Chromium defines this error separately from server permission and Content Security Policy errors.

These requests go directly from the browser to `firestore.googleapis.com`, so Vercel Function logs do not record them. After clearing the browser block, inspect any remaining Firebase error code separately. Preview URLs protected by Vercel Authentication redirect unauthenticated visitors to Vercel sign in, so automated checks need authorized preview access.

Keep integration flags in `.env.development.local` for local development. A plain `.env` also loads during tests and can switch stub tests to network requests. To run focused UI checks while retaining a plain `.env`, override the flags for that command.

```sh
VITE_USE_REAL_CENTRE_DATA=false VITE_USE_REAL_FUNCTIONS=false VITE_USE_EMULATORS=false npx vitest run tests/favouritesRemoval.test.tsx tests/homeNavigation.test.tsx tests/rewardsPresentation.test.tsx tests/trailsScreen.test.tsx
```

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

Directions now open inside Search instead of handing off to Google Maps. This is an intentional user requested change to FR DIS 11 and UC 06. Scheduled closure warnings remain before the planner opens. Walking, cycling and driving use the official OneMap routing API, https://www.onemap.gov.sg/apidocs/routing. The Trails mini map additionally offers public transport routing. Voice guidance and live position tracking remain outside this implementation.

The authenticated Firebase callable getOneMapRoute owns token generation and expiry handling. The client uses the same default Firebase Functions region as existing callables. It does not depend on the simulated payment service flag. NEA and GoWhere destinations both use normalized latitude and longitude. Route coordinates are sent to OneMap for calculation. Route results share a bounded memory cache across planner and trail map mounts. Identical requests for the same user, coordinates and travel mode share pending work and recent successful results. Walking and cycling results expire after one day, driving after fifteen minutes and public transport after one minute. Failed requests are removed immediately so retry can call OneMap again. The cache holds at most one hundred journeys and clears on page reload or sign out. Existing search device location caching remains scoped to the signed in browser session. The routing adapter does not store coordinates in Firestore or application logs.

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


## Hawker Trails, challenges and streaks

The Trails tab lists the seeded trails in `src/features/trails/trailSeed.ts` and reads challenge definitions from the shared Firestore challenges collection. The definitions in challengeSeed.ts initialise that catalogue through the demo seed script. Users can filter trails, open details with a stops map, and start, pause, resume, abandon and check in through `advanceChallengeTrailProgress`. Trail history, challenge progress, earned badges and the dining streak are owner reads of `users/{uid}/userTrails`, `challengeProgress`, `badges` and `streak/dining`. Rules deny every client write to those paths.

A check in asks for device location only when the user taps the stop button and waits up to 20 seconds. The browser decides whether the device is within the stop radius and sends only that result. Coordinates are never stored or sent. The Function trusts that result in this prototype.

Each newly recorded check in also counts as a centre visit challenge activity and a dining streak activity. Every committed simulated purchase, including a CDC QR redemption, runs the trails purchase hook inside the same transaction. It completes a matching qualifying stop of the active trail, advances purchase challenges and advances the dining streak. Stop points and challenge bonuses are added in that same transaction. Each trail stop pays once, including across abandonment and restart. The card point total is the sum of stop awards, not an additional completion bonus.

The trail mini map defaults to walking and offers Public transport and Car. It fits all checkpoints and returned route geometry after its modal becomes visible, and preserves manual zoom after resizing. Public OneMap tiles need no token. Routes use the existing authenticated getOneMapRoute callable and its server owned OneMap secrets. Each public transport section uses the current Singapore departure date and time, not an assumed timetable after eating at earlier stops. Unavailable sections remain labelled unavailable without drawing fabricated routes. A single checkpoint needs no routing request. Source attribution and the OneMap logo appear below the map.

Start, Pause, Resume and confirmed Abandon all call advanceChallengeTrailProgress. The authenticated Function writes users/{uid}/userTrails/{trailId} in a transaction. Start writes the active state and start time. Pause, Resume and Abandon save paused, active and abandoned states while retaining completed and rewarded stops. The frontend rereads the committed record. Confetti appears only after a successful start response. Pending controls show spinners and prevent duplicate actions. No protected trail state is written directly by the client.

After adding public transport support, rebuild and redeploy getOneMapRoute with the frontend. The existing ONEMAP_EMAIL and ONEMAP_PASSWORD secrets must be configured for that Function. No new routing secrets, collection permissions or indexes are needed.

Trails has Explore, Challenges, Badges and History views. Trail, challenge and badge reads have independent timeouts and error states. A failed section does not discard successful reads. Challenge cards appear only after both catalogue and participation reads succeed. A failed challenge read shows retry without fabricating availability or progress. Dining streak reads require a server response.

If progress reports access denied, check the deployed Firestore Rules for the exact Firebase project configured in your local environment. The owner must be allowed to read userTrails, challengeProgress, badges and streak records. An absent record is an empty state, not an access error. Do not loosen ownership or allow client writes to fix a deployment mismatch. Expired Firebase CLI credentials require firebase login with the reauth option before inspecting or deploying rules.

The catalogue has 21 trails across eight compass regions, including two expired routes and the NTU CCDS N4 mock presentation stop. See [catalogue research and image prompts](src/features/trails/trailCatalogue.md). Stop locations are fixed verified catalogue destinations. They do not require the live discovery flag or a successful dataset refresh to render. Location sorting uses the nearest first stop only after permission is granted. Without permission or a successful fix, catalogue order remains unchanged. Device coordinates stay in memory.

Stop rewards use 10, 20 or 30 base points for Easy, Moderate and Hard, plus five per started kilometre from the previous ordered stop. The first stop has no distance bonus. Travel distances are straight line estimates. The mock NTU stop is at 1.346176586042716, 103.6821610515534 with a 200 metre check in radius. Test indoor positioning on the actual presentation phone.

Trails always calls the deployed Function, like Rewards. Deploy the frontend and the following Firebase Functions together after changing the catalogue or reward formula. Deploy the checked in Firestore Rules if the hosted project does not already have these owner read permissions.

* advanceChallengeTrailProgress handles starting, pausing, resuming, abandoning, check ins, challenge joins, badges and streak progress.
* commitSimulatedPurchase includes trail and challenge progress for normal simulated purchases.
* redeemCdcQr includes the same progress hook for merchant CDC QR redemption.
* redeemVoucherQr includes the same progress hook for reward voucher QR redemption.

The purchase hooks are shared server code and are not separately deployable Functions. awardPoints and deductPoints are not called from the Trails client. No new Firestore collection permissions or indexes are required for stop awards. Protected client writes remain denied.

```sh
npm --prefix functions run build
npx firebase deploy --project hawkeryeatwhere-sc2006 \
  --only functions:advanceChallengeTrailProgress,functions:commitSimulatedPurchase,functions:redeemCdcQr,functions:redeemVoucherQr,firestore:rules
```

`VITE_USE_REAL_FUNCTIONS=false VITE_USE_REAL_CENTRE_DATA=false npm test` covers the trail rules, service failures, the streak seam and screen states. These flags prevent local live settings from changing tests that expect stub defaults. `npm run test:firestore` covers the Function, the purchase hook and the read rules in the emulators.

## Wallet payment preferences

Wallet now opens a General tab before its two CDC voucher tabs. It saves the supported default method at users/{uid}/preferences/payment in Firestore and preselects that choice at checkout. The preference uses the configured Firebase project even when purchases use local simulation. No payment credentials are collected.

Deploy the updated Firestore Rules to allow owner reads and supported preference writes. From the frontend root, run npx firebase deploy with the intended project and only firestore rules selected. This feature does not require another Functions deployment. A failed preference read or save leaves manual checkout selection available.

## Home and supermarket rewards

Home shows quick links first, a compact nearby map second, rotating vouchers third and favourite centres last. The header points button opens redemption and its smaller membership crown opens Points. The search form and bottom rewards button were removed. Voucher rotation runs every five seconds, uses an icon control, pauses for interaction and respects reduced motion. MyWallet opens General Wallet and MyVouchers opens the owned reward wallet. Challenges and Trails shortcuts are visibly unavailable until their features exist. Favourites are read for the signed in account and resolve against the current public datasets. The supplied hawker photos are illustrative thumbnails.

The simulated supermarket catalogue offers 5, 10 and 20 SGD vouchers for 500, 1000 and 2000 Hawker Points respectively. General HawkeryEatWhere vouchers offer 2, 5 and 10 SGD for 200, 500 and 1000 points. Both categories use 100 points per dollar. Food and drink offers are retired from the catalogue. New vouchers remain valid for 31 days after redemption. Existing issued voucher records retain their saved values and statuses. Redeploy the redeemReward Function with the frontend because the trusted Function imports this catalogue. No Firestore Rules change is required.

Membership now has four display tiers. Member starts at zero yearly earned points, Silver at 500, Gold at 1500 and Platinum at 3500. The existing thresholds are preserved and Platinum is the highest tier. Redeeming points does not reduce yearly earned progress.

The supplied CDC identifier appears in location details only for a fresh GoWhere CDC listing. A whole NEA hawker centre is not marked as accepting CDC merely because some stalls may accept it. Stale or unavailable acceptance data does not display the identifier.

Generated voucher artwork, supplied brand icons and generation prompts are stored in src/features/rewards/assets. Supplied hawker thumbnails are stored in src/features/home/assets. Use npm test for the frontend checks. If local environment flags select live services, run the tests with VITE_USE_REAL_CENTRE_DATA=false and VITE_USE_REAL_FUNCTIONS=false. The trusted catalogue checks run in tests/rewardsFunctions.test.ts through the Firestore emulator.


## Nearby preview and points activity

The 180 pixel Home map reuses OneMap tiles, shared location pins and the golden device marker. It centres on cached or already permitted device location at zoom 15, showing listed hawker centres and supermarkets within 2 km. Location permission is requested only through the location action when permission has not already been granted. A missing location offers Search for manual entry. Failed datasets preserve places loaded from the other source. Tapping the map opens Search and tapping a pin opens that location details in Search.

Points history rows use readable activity titles and open the corresponding owner receipt or issued voucher snapshot. Older purchases are joined against the owner recent transactions for merchant titles. Older redemptions are linked through their voucher document identifiers. Missing source records remain visibly unavailable with receipt retry where applicable. Points activity reads persisted receipts regardless of the payment simulation flag, while preserving owner checks. Issued voucher values and original point costs are preserved. New trusted events also record the source link and resulting balance. Deploy the updated redemption and purchase Functions with the frontend for the new catalogue and event metadata. Existing committed redemption requests replay their stored result even after a price or catalogue change.


### Home details and bounded maps

Home favourite cards now open the shared centre details screen in a local dialog. Closing it returns to Home. Saving, removal, source attribution and in-app directions remain available. Directions to a centre confirmed closed still require an explicit continuation. Missing closure dates omit the closure label and schedule section. Published future closures appear on saved cards and in details; records whose current availability cannot be verified say “Recorded upcoming closure” and ask the user to check the latest dates.

The Home map supports dragging, pinch zoom and zoom controls while its results and displayed radius remain fixed at 12 km around the device location. Panning does not fetch a new location or move the radius. Background and pin taps retain their Search entry paths. Search and Home use OneMap’s published Default XYZ map bounds, southwest 1.144/103.535 and northeast 1.494/104.502, with a minimum zoom of 11. The minimum increases when the viewport needs a closer zoom to stay inside that rectangle. Resize recalculates the limit. These are map coverage bounds, not a national boundary polygon. Source: https://www.onemap.gov.sg/docs/maps/index.html.

Merchant points activity shows its persisted receipt without the duplicate activity metadata. Redemption details omit the repeated voucher title and simulation footer; the Rewards screen still identifies all rewards as simulated. Newly redeemed vouchers expire exactly 31 days after issuance. Existing issued vouchers retain their stored expiry. Deploy the frontend and updated redeemReward Function together to apply that validity to trusted redemptions. The membership crown opens a top banner showing Member 0, Silver 500, Gold 1500 and Platinum 3500 yearly earned points. Swipe upward, use Close, or press Escape to dismiss it.


### Home polish and redemption deployment diagnosis

Home no longer has a footer disclaimer. Favourite cards show Upcoming Closures followed by the next confirmed future date or date range, or N.A. when none is recorded. A short hint below the cards points users to details for updated closure information. Full details retain source freshness context. The Home details dialog has explicit viewport centring and bounded scrolling. Data source attribution uses the shared circular chevron back control.

The deployed redeemReward source was inspected read only on 26 October 2026. Its source archive was last updated on 22 October 2026 and contains the retired food and generic voucher catalogue. It has no current supermarket or HawkeryEatWhere voucher IDs. The deployed validation therefore rejects these IDs before any points change. The current local Function imports the current twelve reward catalogue entries and passes the complete catalogue redemption checks. The live fix requires deployment of redeemReward only. No rules, account data or existing vouchers need migration.

After explicit deployment approval, run this command from HawkeryEatWhere.

```sh
npx firebase deploy --only functions:redeemReward --project hawkeryeatwhere-sc2006
```

The predeploy hook builds the Functions workspace. Deploying this one callable publishes the current reward IDs, the rate of 100 points per dollar and the validity of 31 days. A rejected catalogue entry now reports that the voucher is unavailable from the rewards service. The client describes sufficient points without promising server eligibility. Do not bypass trusted validation or substitute local voucher issuance when a callable rejects a reward.


### Favourite locations and annual membership earnings

Home uses Your favourite locations and the Search bookmarks panel uses Favourite Locations. The saved document structure and location IDs remain unchanged. Every Home card has an address row. The NEA adapter prefers the combined published address and falls back to the publisher block, street, building and postal fields when the combined field is empty. For example, Buangkok resolves to 70 Compassvale Bow, SENGKANG GRAND MALL, Singapore 544692. Cards fall back to the published postal code or Address unavailable when an upstream record truly lacks an address. Card content starts at the top so unequal address lengths do not shift thumbnails vertically.

Membership uses the sum of positive points events in the current Singapore calendar year. It counts recorded purchase and bonus credits, including credits whose points were later spent. Redemption and other negative events do not subtract from membership earnings. The yearly total is independent of the spendable balance, the old stored yearly counter and the latest fifty history entries. Current history remains bounded while a separate owner scoped query reads all events for the current year. For example, earning 1000 points, spending 500 and then earning 200 produces 1200 membership points and a spendable balance of 700.

The annual query starts at midnight on 1 January Singapore time and ends before midnight on the following 1 January. It uses the existing point event timestamp index and owner read rules. No Function deployment, schema migration or client points write is needed for this calculation. Existing totals may change because balances and incomplete counters no longer stand in for recorded yearly earnings. Historical credits without a point event cannot be reconstructed safely. The current implementation reads one owner year of events, replace it with a trusted aggregate if annual activity becomes large. Publish the frontend and the discovery endpoint to release these changes together.

Favourite location cards explicitly align their contents to the top and prevent thumbnails from shrinking. Images meet the inner top border and keep the same aspect ratio across the row. Text keeps 12 pixel padding, with spare height below shorter content rather than above the image.


## Reward voucher payment setup

General reward vouchers now apply at merchant checkout. Supermarket reward vouchers are redeemed through a three minute QR authorization in Rewards Wallet and confirmed in the admin Supermarket merchant mode. Both flows use trusted Functions and preserve single use. Use VITE_USE_REAL_FUNCTIONS set to true for persisted payment history and wallet integration. The existing admin account and cdcMerchant custom claim are reused.

Build the Functions workspace and deploy commitSimulatedPurchase, redeemCdcQr, createVoucherQr, cancelVoucherQr, inspectVoucherQr and redeemVoucherQr together with the frontend release. No Firestore Rules deployment or existing voucher migration is required. Full behavior, acceptance scenarios and verification commands are documented in src/features/qrpayment/README.md.


## Scan QR camera access

Scan QR starts the rear camera on entry and has no Stop camera button or manual merchant input. Denied or unavailable camera access returns to Home with a Camera access required warning. An unanswered request follows the same path after twenty seconds. A later permission result cannot reopen a closed scanner or redirect another visit. Reentering Scan QR attempts camera access again.

CDC wallet linking is opened explicitly from CDC Wallet, including for unlinked users. The legacy VITE_FORCE_CDC_LINK_PROMPT flag no longer opens an invitation over the scanner. Direct Wallet entry remains independent of camera permission. Admin merchant scanners retain their existing controls and manual payload input. This customer flow follows the camera unavailable exception in UC 18 and replaces the optional manual customer fallback at the user request.


## Voucher QR deployment

The QR authorization Function is exported as createVoucherQr, not createVoucher. From the HawkeryEatWhere directory, build Functions first. The following commands deploy the complete voucher QR flow, including creation, owner cancellation, merchant preview and merchant confirmation. Run them only when a deployment is intended.

```sh
npm --prefix functions run build
npx firebase deploy --project hawkeryeatwhere-sc2006 --only functions:createVoucherQr,functions:cancelVoucherQr,functions:inspectVoucherQr,functions:redeemVoucherQr
```

Reward claiming now hides eligibility feedback after confirmation and shows a small spinner while the request is pending. Supermarket QR authorization stays inside the original voucher detail banner, including loading, retry, expiry and completion states. Checkout shows available general voucher counts, downward selector arrows and one remaining payable total.


## QR transaction state deployment

Deploy the updated frontend and the following Functions together for merchant review notifications and three minute supermarket reward QR expiry. CDC QR expiry remains one minute. The existing owner read Rules cover these status fields, so no Rules update is required.

```sh
npm --prefix functions run build
npx firebase deploy --project hawkeryeatwhere-sc2006 --only functions:commitSimulatedPurchase,functions:inspectCdcQr,functions:cancelCdcQr,functions:redeemCdcQr,functions:unlinkHouseholdWallet,functions:createVoucherQr,functions:inspectVoucherQr,functions:cancelVoucherQr,functions:redeemVoucherQr
```

Payment status screens now use the normal transaction animations and stored receipts. Merchant inspection reports scanned without consuming value. Confirmation supplies success atomically with its receipt. Expired codes and disconnected listeners show an uncertain status and direct users to check records before retrying. In Brave or a content blocker, allow the app Firestore requests if the browser console reports ERR_BLOCKED_BY_CLIENT for Listen Channel. This browser error does not establish that a payment failed.

Receipt points totals also require the updated commitSimulatedPurchase, redeemCdcQr and redeemVoucherQr Functions. They share the purchase commit code and now save pointsBalanceBefore and pointsBalanceAfter atomically with each receipt. Older persisted receipts use the existing purchase point event when available. No Rules or data migration is required. Embedded receipts use the containing banner close button.


## Badge award deployment

Firebase Functions target Node.js 22 through the engines field in functions/package.json. Node.js 20 was decommissioned on 30 October 2026. The Functions lockfile carries the same engine version. Changing the frontend package or local Node installation alone does not change the deployed runtime. For the initial runtime upgrade, redeploy all Functions so existing endpoints also leave Node.js 20.

```sh
npm --prefix functions run build
npx firebase deploy --project hawkeryeatwhere-sc2006 --only functions
```

See [Firebase runtime configuration](https://firebase.google.com/docs/functions/manage-functions#set_nodejs_version).

Badge awards now run inside the same trusted transactions as purchases and trail check ins. Deploy all four Functions below because each payment entry point bundles the shared progress hook. Run these commands from HawkeryEatWhere when ready to deploy.

```sh
npm --prefix functions run build
npx firebase deploy --project hawkeryeatwhere-sc2006 --only functions:commitSimulatedPurchase,functions:redeemCdcQr,functions:redeemVoucherQr,functions:advanceChallengeTrailProgress
```

Redeploy the frontend branch preview as well. Keep VITE_USE_REAL_FUNCTIONS set to true in the Vercel Preview environment for persisted purchases. In browser simulated purchases do not award persisted badges. No Firestore Rules deployment is needed. Existing owner badge reads are allowed and all badge and counter writes remain protected.

First Bite is awarded on a committed simulated purchase. Kopi Connoisseur requires ten committed simulated purchases at a trusted drink stall. Pandan Kopi, merchant m3, is the current drink stall. The prototype has no item quantities, so one qualifying purchase counts once regardless of amount. Forged client merchant attributes do not affect eligibility.

Centre Explorer requires activity at five distinct NEA hawker centres. Qualifying activity is a newly recorded trail check in or a purchase at a trusted hawker merchant with a canonical centre ID. Supermarkets and campus demo locations do not count. Five Centres remains the joined five visits challenge and counts distinct hawker centre check ins after joining. Repeat visits do not advance either unique centre count.

Trailblazer is awarded on completing any full trail. Heritage Walker is awarded on completing East side heritage walk. Regular requires thirty daily qualifying activities. Purchases and new trail check ins both qualify. A Singapore calendar day counts at most once and a gap over twenty four hours restarts the streak.

Existing earned badges and their first earned timestamps are preserved by the new award paths. There is no historical backfill. The new drink and centre counters start from subsequent activity. Legacy streak totals counted activities rather than days. On the next qualifying activity, the server preserves that total as legacyActivityCount and starts verified daily progress at one. An unfinished five visits challenge without stored centre identifiers similarly preserves its old count as legacyProgress and starts distinct centre tracking on its next qualifying check in. Completed challenges and earned badges remain intact.

Acceptance checks use isolated emulator data. Confirm one purchase awards First Bite, ten Pandan Kopi purchases award Kopi Connoisseur, repeats of the same request do not advance counters, failed purchases leave no badges or partial records, five distinct hawker check ins award the explorer badges, and completed trails award their configured badges and Trailblazer. The emulator checks the thirty day boundary using trusted seeded streak records, and the pure rule test checks thirty consecutive dates and same day repeats. Live production and physical location UAT remain separate from these automated checks.

## Challenge participation deployment

Challenges now support explicit joining, leaving and rejoining through advanceChallengeTrailProgress. Leaving stores an abandoned status and preserves progress and distinct centre identifiers. Activity does not advance an abandoned challenge. Rejoining an available challenge resumes its saved progress. Completed and expired challenges cannot be joined again, and rewards remain limited to one grant per completion.

All current challenge definitions now require joining. Existing active and completed progress records remain valid. History displays the current trail and challenge records in separate containers. An abandoned challenge appears in challenge history until it is rejoined. No Firestore Rules change or data migration is required.

Deploy all four Functions together because the purchase endpoints bundle the shared activity handler and challenge definitions. An older purchase Function would otherwise continue advancing abandoned challenges. Run these commands from HawkeryEatWhere when ready to deploy, then redeploy the frontend with the existing real Functions setting enabled.

```sh
npm --prefix functions run build
npx firebase deploy --project hawkeryeatwhere-sc2006 --only functions:advanceChallengeTrailProgress,functions:commitSimulatedPurchase,functions:redeemCdcQr,functions:redeemVoucherQr
```

Focused UI and contract checks can run without live services.

```sh
VITE_USE_REAL_CENTRE_DATA=false VITE_USE_REAL_FUNCTIONS=false VITE_USE_EMULATORS=false npx vitest run tests/trailsScreen.test.tsx tests/trailsService.test.ts tests/trailsLogic.test.ts tests/homeNavigation.test.tsx tests/badgeSubscription.test.ts tests/badgeCelebration.test.tsx tests/contractProvider.test.ts tests/stubSelfCheck.test.ts
npm run test:firestore
```


## Firestore demo challenge catalogue

Challenge definitions now live in the top level challenges collection. The frontend and trusted progress transactions read and validate the same documents. Only signed in users may read this catalogue. Every client write remains denied. No user progress, badges, points or wallets are seeded.

The catalogue has the three original challenges and six additional demo quests. The new quests cover one, two and three distinct hawker centre check ins, plus one, five and ten simulated purchases. Demo quests are labelled in the UI and expire on 31 December 2027 at 23.59 Singapore time. The visit quests exclude repeated centres and mock trail locations, matching the existing trusted visit criteria.

On 5 November 2026 the nine missing definitions were created in hawkeryeatwhere-sc2006. A second check found no missing definitions. Existing documents and user records were preserved. The seed script uses trusted application credentials when GOOGLE_APPLICATION_CREDENTIALS is configured, or the existing Firebase CLI developer session. It does not print or save tokens. It also supports the Firestore emulator.

These commands run from HawkeryEatWhere. Seeding creates missing documents only and never overwrites an existing definition. The first seed command previews the missing entries. The second writes them.

```sh
npm --prefix functions run build
node functions/scripts/seed-demo-challenges.cjs hawkeryeatwhere-sc2006 --dry-run
node functions/scripts/seed-demo-challenges.cjs hawkeryeatwhere-sc2006
```

Deploy the Rules and all four progress and purchase Functions before publishing the frontend. This catalogue migration supersedes the earlier note that no Rules deployment was needed. The seed must run before the new Functions start reading the catalogue. Catalogue edits do not require rebuilding the frontend or Functions, but changing a reward or target for an existing participation should be avoided. Use a new definition ID for a new quest so existing completion and reward records retain their meaning.

```sh
npx firebase deploy --project hawkeryeatwhere-sc2006 --only firestore:rules,functions:advanceChallengeTrailProgress,functions:commitSimulatedPurchase,functions:redeemCdcQr,functions:redeemVoucherQr
```

Challenges now shows active quests first, followed by quests available to join or rejoin. Joining and leaving stay in Challenges. Explore shows the current trail once and excludes it from Find your next trail. History contains completed, abandoned and expired records in the collapsible Trail History and Challenge History archives. Both archives and their status groups start collapsed. Active entries are not duplicated in History. Expired catalogue quests remain viewable there even when never joined.

Catalogue validation and display checks run with the existing trail suites. The emulator suite additionally checks signed in reads, denied client mutations, dynamic challenge rewards and seed script replay.

```sh
VITE_USE_REAL_CENTRE_DATA=false VITE_USE_REAL_FUNCTIONS=false VITE_USE_EMULATORS=false npx vitest run tests/challengeCatalogue.test.ts tests/trailsScreen.test.tsx tests/trailsService.test.ts tests/trailsLogic.test.ts tests/homeNavigation.test.tsx tests/badgeSubscription.test.ts tests/badgeCelebration.test.tsx
npm run test:firestore
```


## Challenge catalogue access denied

If both new challenges and active challenges show access denied after the catalogue migration, check the deployed Rules rather than reseeding records. On 5 November 2026 the deployed hawkeryeatwhere-sc2006 Rules still allowed owner challengeProgress reads but did not include the top level challenges catalogue read rule. The local Rules differ only by that signed in catalogue permission. Both challenge views need the catalogue, so the missing permission causes both to fail.

The narrow fix is to publish the existing Firestore Rules. This allows authenticated catalogue reads while keeping client writes denied and preserving all owner restrictions. Run from HawkeryEatWhere after approving the Rules deployment.

```sh
npx firebase deploy --project hawkeryeatwhere-sc2006 --only firestore:rules
```

The Firestore Rules fix was deployed to hawkeryeatwhere-sc2006 on 5 November 2026 with user approval. After the release propagates, use Try again in the app or reload it. No reseed, account recreation or permission broadening is required. The Functions deployments described above remain necessary for joining and tracking the new dynamic quests, but they do not control browser Firestore read permissions.

The History archive labels are now Trail History and Challenge History. They retain the existing independent disclosure behaviour.


## Sequential trail check ins and achievement feedback

Trail details now has one check in button above Pause and Abandon. It targets the first unfinished checkpoint in the stored trail order. Its number and colour follow that checkpoint pin. Location checks and trusted commits retain their existing loading, failure and permission handling. The button advances only when saved progress includes the completed checkpoint. Paused, expired and completed trails do not offer check in. Previous out of order progress remains valid and the next button targets the first unfinished gap. Qualifying purchase behaviour and backend validation are unchanged.

Completed checkpoint rows use a grey surface, grey labels and their existing Completed text and tick. Stop rows no longer contain individual check in buttons. Demo challenge cards use the existing medallion artwork, with map artwork for centre visits and food artwork for simulated purchases. Their configured point rewards remain unchanged.

The authenticated app observes committed userTrails snapshots as well as earned badges. New completed stops enter the same congratulations dialog queue used for badges. Stop messages identify the stop and trail, while badge messages retain their earned badge text. Each dialog has the existing artwork, confetti and Yay button. The first server snapshot is a baseline, and cached or pending snapshots never celebrate. Repeated saved snapshots do not replay a completion. Clearing progress on a restarted trail allows its new completions to celebrate again. Listener cleanup follows the authenticated app lifecycle and simultaneous badge and stop awards queue without overlapping dialogs.

These changes require only a frontend rebuild and deployment. They add no protected writes or new collection permissions, and do not require another Functions or Rules deployment. The earlier catalogue backend deployment requirements remain separate. Live authenticated progress and physical device UAT should verify the final experience after frontend deployment.


## Mini map location pulse and fullscreen trail route

All maps that show the device position now share a small animated radius around the golden location marker. Discovery, Home nearby places, directions and trail maps use the same marker styles. The marker itself stays fixed while its decorative ring pulses. Reduced motion keeps a static ring instead. The ring is a visual location cue and does not claim to represent GPS accuracy.

The trail mini map now includes fullscreen and Centre on my location controls at its top right. Expanding uses a native dialog that fills the viewport, including on mobile browsers without the platform Fullscreen API. The same Leaflet instance, selected travel mode, route geometry and checkpoint state remain mounted. Escape or the exit icon returns to the trail briefing and restores focus to the expand control. Resizing and collapsing refit the full route and checkpoints.

Trail maps use known device coordinates from the existing memory only session. They request location automatically only when permission is already granted. Pressing Centre on my location explicitly refreshes device coordinates and centres the map. Pending location requests show a spinner. Denied or unavailable location shows a nearby retry explanation and preserves route browsing. No coordinates are written to Firestore or storage.

Trail pins are now 26 pixels instead of 32. Route framing uses less outer padding and fractional zoom for roughly twenty percent closer framing while keeping the entire returned route and every checkpoint visible. Single checkpoint trails use a closer bounded overview without requesting directions. Attribution remains visible in both map sizes.

Completed trails no longer appear in Explore or its available trail count. They remain viewable under Trail History. Active and paused trails continue to appear once in the current trail section and stay out of the next trail list.

These changes need a frontend rebuild and deployment only. No new Functions, Firestore Rules, catalogue data or user progress changes are required.


## Map interaction and account settings

Discovery, Home, trail and directions maps keep four rows of tile buffer and wait for panning or pinch zoom to settle before requesting tiles for the final viewport. Trail and directions maps fit once when visible and again when route geometry changes. Routine resize and trail completion updates preserve manual zoom. Fullscreen trail expansion and collapse retain their explicit route overview.

Trail and directions routes show repeated chevrons in route order. The shared golden device pin can display a north referenced heading from supported device sensors. Enable compass requests sensor permission only after a button press where the browser requires it. Relative rotation readings do not create a heading arrow. Denied or unsupported sensors preserve the location dot. Sensor listeners and compass controls are removed with their marker. Orientation updates do not move the map or request another route. This remains a route preview without continuous location tracking.

Settings is the sixth bottom navigation tab. It reads the signed in account email from Firebase Authentication and the saved username from the existing owner profile. Failed profile reads offer retry and preserve Logout. Logout uses the existing Firebase sign out service and the confirmation required by UC 12. Cancellation keeps the session. Successful sign out returns to authentication and clears device location and route cache memory. Failed logout shows an error and allows retry.

Run npm test for map viewport, route direction, cache lifetime and isolation, compass permission, Settings and authentication checks. A frontend deployment is sufficient for these changes. No new dependencies, Functions, Rules, secrets or persistent storage are required. Physical device sensor accuracy, mobile Safari and Chrome behaviour and live OneMap availability still require device verification.

## Membership perks and immediate cashback

Membership uses positive Hawker Points events in the Singapore calendar year, independent of redeemed points. Member has no perks. Silver starts at 500 points and grants a free 2 dollar General voucher and 1 percent cashback. Gold starts at 1500 points and grants a free 5 dollar General voucher and 5 percent cashback. Platinum starts at 3500 points and grants a free 10 dollar General voucher and 10 percent cashback.

Each reached tier grants one free voucher per calendar year, including skipped tiers. Rewards displays saved points before reconciling missing current year tier vouchers in the background. Already issued tier vouchers skip reconciliation, including used or expired vouchers. A reconciliation failure preserves loaded points and offers retry. Checkout still verifies membership before confirming the discount. Trusted purchase and trail awards also issue newly earned tier vouchers within their existing atomic commit. Used and expired vouchers are never replaced in the same year. Free vouchers retain the standard 31 day validity and cost no points.

Cashback is an immediate simulated discount on the amount remaining after reward vouchers. CDC funded amounts remain eligible. Round cashback down to whole cents. The tier before the purchase determines its rate. Points are earned on the amount after cashback. The receipt stores original amount, tier, rate, cashback and final amount paid, so later tier changes do not change historical receipts. Requests with a stale checkout discount are rejected for review before confirmation. Replays return the first committed result.

Deploy the Functions together before rebuilding the frontend with VITE_USE_REAL_FUNCTIONS set to true.

```sh
npm run build
npm --prefix functions run build
npx firebase deploy --only functions:syncMembershipPerks,functions:commitSimulatedPurchase,functions:redeemCdcQr,functions:redeemVoucherQr,functions:advanceChallengeTrailProgress
```

No Firestore Rules change or manual balance migration is required. Run npm test for component and local simulation checks, and npm run test:firestore for trusted atomic operations and ownership checks.

Acceptance scenarios cover FR HP 08 and UC 27 membership presentation, UC 23 receipts, and FR RWD 08 through 11 voucher storage and use. The requested free tier vouchers and immediate cashback extend the SRS membership benefits. Check Member with no discount, each higher tier with the configured rate, a skipped tier awarding all reached vouchers, repeated requests preserving one award, a purchase crossing a threshold applying its new rate only next time, voucher funded value earning no cashback, failed writes changing nothing and the Singapore year boundary resetting eligibility. Check the checkout retry state when membership retrieval fails or the quoted discount changes.
