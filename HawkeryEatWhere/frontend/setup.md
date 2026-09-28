# HawkeryEatWhere frontend

Mobile-first React + TypeScript app, built with Vite and styled with Tailwind CSS. Firebase Authentication and Cloud Firestore are initialized in `src/firebase.ts` when local Firebase settings are present.

## Run locally

```sh
npm install
npm run dev
```

Copy `.env.example` to `.env.local`, then fill it with the web app configuration from Firebase Console. In PowerShell, use `Copy-Item .env.example .env.local`. Vite reads `VITE_` variables at startup, so restart the dev server after changing them. Firebase exports `auth` and `db` as `null` until valid settings are present.

## Useful commands

```sh
npm run dev     # Start local development server
npm run lint    # Check source with Oxlint
npm run build   # Type-check and create production build
npm run preview # Serve the production build locally
```

## Source layout

- `src/App.tsx` — app entry screen; feature screens can be added as they are implemented.
- `src/firebase.ts` — shared Firebase app, Authentication, and Firestore instances.
- `src/index.css` — Tailwind entry point and small global defaults.
- `vite.config.ts` — React and Tailwind Vite plugins.

Keep Firebase reads and writes in feature-specific data modules as the app grows. Firestore rules and trusted Cloud Functions must enforce ownership and protected updates; browser configuration is not an authorization boundary.
