# HawkeryEatWhere project instructions

At the start of every HawkeryEatWhere request, read this file and [`implementation.md`](implementation.md). This file holds the working rules, SDLC workflow, product constraints, technology, and UI design system. `implementation.md` is the living ledger of current build state. Read the relevant SRS requirement, use case, data dictionary entry, and existing implementation before changing behavior. The SRS in [`../Lab2/HawkeryEatWhere_SRS_Lab2.pdf`](../Lab2/HawkeryEatWhere_SRS_Lab2.pdf) is the product contract.

## Non-negotiable working hooks

### Ponytail — full, every task

- Apply YAGNI. Trace the actual user flow and all callers before editing; fix root cause at the shared point.
- Reuse the repository's existing components, helpers, types, libraries, and patterns. Prefer platform features and installed dependencies. Add no abstraction, dependency, config, boilerplate, or future-proofing without a concrete current requirement.
- Make the smallest complete change across the fewest files. Do not shrink away validation at trust boundaries, security, accessibility, required error handling, or explicit SRS behavior.
- Keep deliberate shortcuts visible with a `ponytail:` comment naming the real ceiling and a practical upgrade trigger.
- Leave the smallest runnable check for nontrivial new logic. Use the repository's existing checks; do not build test scaffolding just for its own sake.

### Caveman — full, every response

- Keep prose terse: drop filler, pleasantries, and needless articles; use short direct sentences. Keep technical terms, identifiers, errors, and code exact.
- Write code, requirements, and documentation in clear standard English; Caveman applies to conversational prose, not code or project artifacts.
- Do not compress security warnings, destructive-action sequences, or instructions where omitted words could make the meaning ambiguous.
- Honor explicit `/ponytail lite|full|ultra`, `/caveman lite|full|ultra`, `stop ponytail`, `stop caveman`, or `normal mode` changes from the user.

### Code comments and documentation

Write code comments in clear, simple, intuitive English that identifies key actions, inputs, state changes, and non obvious logic. Keep comments concise and accurate. Use only commas and full stops for punctuation in comments and project documentation. Do not use semicolons or dashes.

## SDLC

1. **Understand:** Check `git status`, repository instructions, app structure, affected callers, and existing conventions. Read the relevant SRS requirement IDs end to end. Separate confirmed requirements from assumptions; ask only when ambiguity blocks a safe, correct implementation.
2. **Plan:** State a short implementation plan for nontrivial work. Keep scope tied to the requested change and SRS. Identify data ownership, error states, permission states, and acceptance checks before coding.
3. **Design:** Reuse current architecture. Keep UI, application logic, external-data adapters, and Firebase access separated as required by `NFR-MAI-01/02`. Keep trusted mutations on authenticated Cloud Functions; enforce record ownership with Firestore Security Rules.
4. **Implement:** Make small, reviewable changes. Validate untrusted inputs, handle loading/empty/error/success states, and preserve usability when unrelated services fail. No silent scope expansion or fake live integrations.
5. **Verify:** Run the narrowest relevant checks already provided by the project, plus type/build checks when the change can affect them. Add or update focused automated checks for new nontrivial logic where the repo supports them. Check the relevant SRS acceptance criteria, security boundaries, responsive behavior, contrast, and touch targets when affected. Report checks not run and why; never claim a check passed unless it ran.
6. **Review:** Inspect the complete diff and status. Look for regressions, accidental files/secrets, duplicated logic, unsupported claims, and unimplemented error paths. Remove temporary artifacts. Update nearby documentation when behavior or setup changed.
7. **Deliver:** Summarize changed files and behavior, requirement IDs covered, verification results, and material limitations. Do not commit, deploy, publish, or contact anyone unless the user explicitly asks.

## Feature acceptance and UAT

- Define user acceptance criteria and a few UAT scenarios from the relevant SRS requirements before building each feature.
- Add focused automated checks while implementing behavior, especially for data ownership and protected operations.
- Run UAT through the completed user flow before treating a feature as done. Record and fix failures, then repeat key scenarios during final regression testing.
- Keep backend service tests and UAT distinct. Service tests verify code and rules, while UAT verifies the user experience against the acceptance criteria.

## Product

HawkeryEatWhere is a student-project, responsive, mobile-first web application for discovering Singapore hawker centres, checking scheduled closures, and using simulated purchases and loyalty features. It is not affiliated with the Singapore Government. It does not transfer money, process official CDC vouchers, or integrate with a live payment service.

### Source of truth

- Product requirements: [`../Lab2/HawkeryEatWhere_SRS_Lab2.pdf`](../Lab2/HawkeryEatWhere_SRS_Lab2.pdf), version 1.3, dated 24 September 2026.
- Its functional requirement IDs (`FR-*`), nonfunctional requirement IDs (`NFR-*`), business rules, data dictionary, and use cases are authoritative. Read the relevant SRS sections before changing a feature. If code, mockups, diagrams, or older Lab 1 material conflict with the SRS, surface the mismatch and follow the SRS unless the team explicitly decides otherwise.
- Some feature specs under `.kiro/specs/` include deliberate changes beyond the SRS. Where a spec intentionally diverges, the spec governs that feature; keep the divergence documented in the spec and do not silently revert it to the SRS.
- The SRS calls several feature priorities proposed and subject to team confirmation. Do not treat those priorities as confirmed commitments.

### User access

- A prospective user can access account creation. A registered user without a valid session can access sign-in. All other features and account data require authentication.
- Firebase Authentication owns account creation, email/password sign-in, sign-out, and user identity. Never store plaintext passwords or application-managed password hashes.
- Account-specific records must be scoped to the authenticated Firebase user. Enforce ownership in Firestore Security Rules and trusted backend operations, not only in the UI.

### SRS feature areas

Implement only the feature and behavior requested, using its `FR-*` requirements and linked use cases for acceptance criteria:

1. Account access and authentication (`FR-ACC`).
2. Hawker-centre discovery, map/list, search, details, and directions (`FR-DIS`).
3. Scheduled closure information (`FR-CLO`): when the user requests directions to a closed centre, show a warning that it is closed; also list closure information in the centre detail view. Do not block directions unless a separate requirement calls for it.
4. Simulated QR purchases, receipts, and CDC wallet (`FR-QRP`, `FR-CDC`).
5. Hawker Points and point history (`FR-HP`).
6. Hawker Trails and check-ins (`FR-TRL`).
7. Favourites (`FR-FAV`).
8. Challenges, badges, and streaks (`FR-CHL`).
9. Rewards, redemption, and reward vouchers (`FR-RWD`).

Check exact IDs and requirements in the PDF; this list is a navigation aid, not a replacement for them.

## Required technology and integrations

- Frontend: React, TypeScript, Vite, Tailwind CSS, and reusable React UI components.
- Authentication and persistence: Firebase Authentication and Cloud Firestore.
- Trusted operations: Firebase Cloud Functions for committing simulated purchases, changing protected balances/points, advancing protected progress, and redeeming rewards.
- Centre data: data.gov.sg NEA Hawker Centres (GEOJSON), dataset `d_4a086da0a5553be1d89383cd90d07ecd`.
- Scheduled closures: data.gov.sg Dates of Hawker Centres Closure, dataset `d_bda4baa634dd1cc7a6c7cad5f19e2d68`.
- Optional supplemental centre data: NEA Market and Food Centre, dataset `d_a57a245b3cf3ec76ad36d55393a16e97`. Match conservatively; do not merge uncertain records.
- Maps: Leaflet with MapTiler Cloud tiles, including required MapTiler and OpenStreetMap attribution. Hand directions to the configured external map service.
- QR scanning: browser camera APIs with `@zxing/browser`; validate decoded payloads before showing purchase confirmation.
- Hosting/network: Vercel and Firebase services over HTTPS.

Inspect the existing repository configuration before installing packages or selecting versions. Keep each external-data adapter separate from UI rendering, and map external records into the SRS Centre and Closure Record models.

## Nonfunctional acceptance constraints

- Responsive mobile browser UI at 360–430 px; target latest two major versions of mobile Chrome and Safari. No native app, offline cache, offline synchronization, or PWA offline support.
- Keep standard primary body text readable and controls accessible. Essential text contrast must be at least 4.5:1; primary touch targets at least 44×44 px. Never communicate status through color alone.
- Show loading feedback when an external dataset or map service takes over 3 seconds. Ordinary screens and submitted search/filter/sort results target display within 5 seconds under a stable network. The SRS target is 100 concurrent simulated users.
- Show understandable errors and preserve unrelated functionality when a dependency fails. If current centre/closure data cannot be retrieved, label it unavailable; do not present stale or unverified availability as current. Offer retry where required.
- Use scheduled closure data in the centre detail view and show a warning when the user requests directions to a closed centre.
- Store only data needed for documented features. Discard raw location coordinates after deciding whether a trail check-in is within range.
- A simulated transaction must atomically update all applicable wallet, transaction, receipt, points, and progress records, or update none. Persist committed state across restart.
- Show visible success/error feedback after account, wallet, purchase, reward, trail, and settings operations. Require explicit confirmation before committing a simulated transaction or abandoning a trail.

## SRS-specific safeguards

- Preserve authenticated access boundaries and per-user data ownership on every route and backend operation.
- Never let the frontend directly award Hawker Points, modify protected wallet balances, or issue vouchers. Treat related multi-record operations as all-or-nothing.
- Mark purchase, payment, CDC wallet, voucher, and reward-voucher behavior as simulated. Never imply actual payment or official voucher processing.
- Validate QR payloads before confirmation. Request camera/location permission only when needed; provide the specified manual-location fallback. Discard raw check-in coordinates after the distance decision.
- Never present unavailable, stale, or unverified closure data as current. Display source/last-updated details when the SRS requires them; provide retry for invalid/unavailable dataset responses.
- Show closure details in the centre view and warn when the user requests directions to a closed centre. Do not block directions unless a separate requirement requires it.
- Preserve required data attribution, confirmations, visible operation feedback, and accessible status cues.

## Scope boundaries

- Any balance, purchase, transaction, voucher, receipt, and payment movement is simulated and labeled as such in the UI. No real money moves; no official CDC value is consumed.
- No official government CDC or bank/payment API is used.
- No background browser push, SMS, or email notifications. Account deletion and production data-retention/archival lifecycle are outside prototype scope.
- Elderly Mode and favourited-centre closure notifications are out of scope. Do not implement them and do not treat them as release requirements.
- Location, camera, network, Firebase, external dataset, and map availability are dependencies. Request browser camera/location access only for the related user action. Provide manual location selection if location access is unavailable; explain when camera-dependent scanning cannot be used.
- Do not invent live integrations, dataset fields, availability, or service guarantees. Make unavailable or simulated values explicit.
- Do not add offline/PWA behavior, push/SMS/email notifications, native apps, real payment/CDC integrations, account deletion, or data lifecycle features unless the user changes scope.

## Code documentation

- Document every new or changed public service function in clear English. Explain its purpose, inputs, returned data and meaningful error states.
- Explain source assumptions, security boundaries and transformations that are not obvious from the code. Keep comments next to the relevant logic and update them when behavior changes.
- Keep usage, configuration and test instructions in the nearby setup documentation. Avoid comments that only repeat the code.

## UI design system

### Design direction

Use a warm, grounded visual language inspired by Singapore hawker centres: everyday food culture, natural daylight, familiar materials, and clear wayfinding. Product UI should feel welcoming and practical, not like a generic food-delivery dashboard.

### Color tokens

| Token | Value | Use |
| --- | --- | --- |
| Kaya cream | `#FFF4E3` | Main page background |
| Ink | `#29251F` | Primary text and headings |
| Chilli | `#B93B2D` | Primary actions and active navigation |
| Pandan | `#2D6647` | Supporting actions, focus, and positive status |
| Clay | `#E7D7C5` | Dividers, quiet borders, and image fallback |
| Paper | `#FFFDF8` | Form fields and small reading surfaces |

Define colors as CSS custom properties in `src/styles/global.css`. Keep text contrast at or above 4.5:1. Do not use color alone to communicate errors, success, or selection. Avoid purple defaults, gradients used as decoration, and dark mode unless a feature requires them.

### Typography

- Use Fraunces for display headings and DM Sans for interface text. Keep local fallback stacks in global CSS so the app remains readable when remote font loading fails.
- Use expressive headings sparingly; controls, helper text, and longer content use the interface face.
- Maintain a clear hierarchy, readable body sizing, and sentence case labels. Avoid all-caps eyebrow labels and decorative microcopy.

### Layout and spacing

- Design from 360–430 px mobile widths first; adapt at wider breakpoints without changing the information hierarchy.
- Use one clear composition per screen. Give each section one purpose and a visible heading.
- Use the 4, 8, 12, 16, 24, 32, 48, and 64 px spacing scale defined in global CSS.
- Prefer open layouts and direct content hierarchy. Use a bounded surface only when it contains an interaction or improves comprehension; avoid ornamental cards and floating panels.
- Keep primary touch targets at least 44×44 px and preserve comfortable input spacing.

### Imagery

- Prefer images supplied with the project. If none fit, generate a project-local image asset; do not hotlink web images.
- Use real place and food context with natural light and believable detail. Do not use images as abstract decoration or place detached badges and callouts over them.
- Hero or lead imagery should be edge-to-edge and visually dominant. Use meaningful alt text for informative images; mark purely decorative images accordingly.
- Keep image assets beside the feature that owns them when they are feature-specific; use `src/assets/` only for genuinely shared assets.

### Interaction and motion

- Use semantic HTML, visible labels, native input behavior, and direct button copy. Show pending, success, and error feedback near the action that caused it.
- Provide visible keyboard focus, useful validation messages, and disabled states while asynchronous actions are pending.
- Use motion to clarify state changes or provide a restrained entrance. Keep transitions short, avoid bouncy or large movement, and honor `prefers-reduced-motion`.

### Accessibility and responsive behavior

- Keep essential text contrast at least 4.5:1 and primary controls at least 44×44 px.
- Support keyboard navigation and screen readers with labels, headings, status regions, and error announcements.
- Do not hide essential content at narrow widths. Verify layouts at 360 px, 430 px, and desktop widths.

### Frontend organization

- Put each implemented UI feature under `src/features/<feature>/`; colocate its screen, feature-only components, styles, service adapters, and assets.
- Put shared Firebase initialization and other shared infrastructure in `src/lib/`.
- Put global tokens and resets in `src/styles/`. Keep `App.tsx` and `main.tsx` as app entry points.
- Add shared components only after more than one feature needs them. Keep package, Vite, and TypeScript configuration files at the frontend root.
