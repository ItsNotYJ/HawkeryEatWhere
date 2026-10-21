# Implementation ledger

## Current Firestore phase

User profiles and favourites have client services and Firestore Rules. The profile defaults to the Firebase Authentication email once. Users may change only their own display name. Favourite records contain stable centre IDs and save times. No Elderly Mode preference is included.

## Protected application data

The later Cloud Functions phase will add `users/{uid}/wallet/cdc` with separate general and supermarket balances in cents, expiry dates, and a simulated household identifier. `walletEvents` will record credits and deductions. `users/{uid}/loyalty/points` and `pointEvents` will hold the current points balance and every points change. Membership tier can be derived from configured thresholds.

`users/{uid}/transactions/{id}` will be the committed purchase record and source for its digital receipt. It will include the merchant, amount in cents, payment allocation, points earned, and timestamp. Challenge progress, earned badges, trail participation, reward redemptions, and issued vouchers will live in separate user subcollections when their related Functions are implemented.

Trusted authenticated Functions must validate purchase and redemption requests. They must update affected balances, histories, rewards, and progress in a single Firestore transaction, with a request ID to reject duplicate commits. Firestore Rules must continue to deny direct client writes to these protected records. No real payment or official CDC value is transferred.

## Public data adapters

`server/dataGovSg.ts` fetches NEA Hawker Centres GeoJSON dataset `d_4a086da0a5553be1d89383cd90d07ecd` and the paginated Dates of Hawker Centres Closure dataset `d_bda4baa634dd1cc7a6c7cad5f19e2d68`. It maps source fields into internal records, retains dataset update metadata, and rejects invalid responses. It marks unconfirmed closure dates without claiming the centre is open. It links closure rows to centre IDs only when the postal code is unique on both sides.

The data.gov.sg documentation allows public requests for testing. A key raises rate limits and uses the `x-api-key` header. Keep that key in a server secret, never browser code. Do not copy these datasets into permanent Firestore records for this prototype.

## Search feature

The Search tab is built. `src/features/search/SearchScreen.tsx` composes three bands, the search bar with saved centres on top, a compact Leaflet map in the middle at one third of the screen height, and an independently scrollable centre list below. All discovery rules are pure functions in `src/features/search/logic/`, so the map only draws the set it is given.

The data path is the Vercel endpoint in `api/`. `api/centreDataPayload.ts` builds the response from the adapter and maps every failure to one of the three kinds. `api/centre-data.ts` is the thin handler and sets a short edge cache. The browser reads it only through `src/lib/centreData/`, which validates the payload and reports a typed failure.

The record types now live in `src/lib/centreData/models.ts` and `server/dataGovSg.ts` re-exports them as type only exports. That is a type only change with no adapter behaviour change, and it keeps the Node adapter out of the browser build project.

Search does not need a Firestore change. Saved centres still use `users/{uid}/favourites/{centreId}` and the existing favourites service, and the status shown next to each saved centre comes from the closure data.

Pending items are the deployed endpoint, the MapTiler key origin restriction, and the Home seam consumer. Home has no seam modules today, so `lookupCentre` and `openCentreDetails` exist in the agreed shapes with swap point comments and nothing calls them from Home. They become live when Home adds its provider.

The search box offers autocomplete from the records already loaded. The SRS does not ask for it, so it is recorded as an addition in `design.md` and `tasks.md`, and it does not change which centres the results contain.

For local work `vite.config.ts` serves `api/centre-data` behind `VITE_USE_REAL_CENTRE_DATA`, so the screen can read the live data.gov.sg records without a deployment. With the flag off the stub provider keeps the screen usable offline.

Verification on 21 October 2026. `npm run lint` reported no warnings or errors. `npm run build` passed. `npm test` passed 20 files and 86 tests, and `npm run test:datasets` passed its 8 adapter tests. The built bundle contains no `DATA_GOV_SG_API_KEY` and no adapter code. The endpoint was exercised against live data.gov.sg through the local middleware and returned 129 centres with 112 matched closure records. The tile requests were checked against MapTiler with a real key. The external map handoff and the closed centre warning were checked by tests. `npm run test:firestore` was not run, because the machine has Java 8 and the Firestore emulator needs Java 21 or newer. The layout was not measured on a physical phone.

## Catalogue seed

TBD. Simulated merchant records need valid simulated QR payloads that can be printed or displayed in real life. Prepare a small repeatable seed set for merchants, challenges, rewards, and trails only when those features and their trusted operations are ready.

## Interface work

Feature screens may call these services after their related backend operations exist. Favourite operating status will come from the closure adapter in the later feature screen, not the saved favourite document.
