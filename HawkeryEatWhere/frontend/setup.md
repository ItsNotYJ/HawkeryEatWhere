# HawkeryEatWhere frontend

Mobile-first React + TypeScript app, built with Vite and styled with Tailwind CSS. Firebase Authentication and Cloud Firestore are initialized in `src/firebase.ts` when local Firebase settings are present. Authentication operations live in `src/services/authService.ts`.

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

## Source layout

- `src/App.tsx` — app entry screen; feature screens can be added as they are implemented.
- `src/firebase.ts` — shared Firebase app, Authentication, and Firestore instances.
- `src/services/authService.ts` — documented email/password account creation and sign-in, sign-out, and auth-state subscription methods. Firebase errors propagate to the caller.
- `src/index.css` — Tailwind entry point and small global defaults.
- `vite.config.ts` — React and Tailwind Vite plugins.
