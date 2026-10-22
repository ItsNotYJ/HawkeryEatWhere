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
npm run dev     # Start local development server
npm run lint    # Check source with Oxlint
npm run build   # Type-check and create production build
npm run preview # Serve the production build locally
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
- `src/lib/firebase.ts` — shared Firebase app and Authentication instance.
- `src/lib/firestore.ts` — Firestore instance, loaded only by features that use it.
- `src/styles/global.css` — Tailwind entry point, design tokens, and global defaults.
- `vite.config.ts` — React and Tailwind Vite plugins.

Rewards initialization runs when the rewards screen loads. A rewards service outage does not block registration or sign in. Deploy initializePoints and the owner read rules before using rewards against the hosted Firebase project.

## Annual rewards and progress

Spendable points expire at the Singapore year boundary after 31 December. The current year earned total drives membership tier, so spending points does not lower the tier. The rewards screen reads badges and dining streak progress from Firestore. A verified purchase can be recorded once through `recordDiningActivity`, which awards First Bite and the 30 day Regular badge. Other badge criteria require the later purchase and trail implementations. Deploy updated rules and Functions before using these paths on a hosted project.
