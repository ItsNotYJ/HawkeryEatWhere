# HawkeryEatWhere frontend

Mobile-first React + TypeScript app, built with Vite and styled with Tailwind CSS. Shared Firebase Authentication is initialized in `src/lib/firebase.ts`; Firestore lives in `src/lib/firestore.ts` and loads only in features that use it. The authentication screen and methods are grouped under `src/features/auth/`.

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

- `src/App.tsx` — app composition entry.
- `src/features/auth/` — sign-in/account creation screen, auth methods, feature styles, and auth imagery.
- `src/lib/firebase.ts` — shared Firebase app and Authentication instance.
- `src/lib/firestore.ts` — Firestore instance, loaded only by features that use it.
- `src/styles/global.css` — Tailwind entry point, design tokens, and global defaults.
- `vite.config.ts` — React and Tailwind Vite plugins.
