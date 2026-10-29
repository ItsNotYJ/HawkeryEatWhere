# HawkeryEatWhere class diagram samples

These are three separate design model views. Each view contains only one class category, as required by the professor.

1. `Boundary-Classes.mmd` contains user interface and external service boundary classes.
2. `Control-Classes.mmd` contains workflow coordination and policy classes.
3. `Concrete-Classes.mmd` contains domain entities, value objects and enumerations.

Import each file into draw.io separately through Insert, Advanced, Mermaid. Keep them as separate pages or separate diagram files. Do not merge the class boxes back into feature pages.

The diagrams are a design model, not a claim that every class exists as a literal TypeScript class. React components, service modules, Cloud Functions and policy helpers can implement the shown responsibilities.

Before submission, add a small legend to each diagram and label planned responsibilities that are not implemented. Do not add Elderly Mode, closure notification classes, notification preferences, real payment services or official CDC processing.

## Dialog map result

The current FigJam board is not sufficient as the complete dialog map. It covers parts of discovery and rewards, but it still contains outdated discovery date and manual origin paths. It also lacks complete authentication recovery, ordinary purchase, CDC Wallet, payment preference, customer and merchant QR authorization, points, challenges, streak, trails and favourites flows.

For each major flow, show user actions, system responses, loading, empty, success and error states. Protected submissions also need a pending state, an uncertain outcome state and recovery using the same request identifier.

## System architecture artifact

A system architecture artifact is a separate diagram showing how deployed components and external services communicate. It is not a class diagram or dialog map.

The HawkeryEatWhere architecture diagram should show the browser frontend, Vercel hosting and public API endpoints, Firebase Authentication, Firestore, authenticated Cloud Functions, public data adapters, data.gov.sg, GoWhere, OneMap, MapTiler, browser camera access and browser location access.

Show the browser to server and server to Firestore trust boundaries. Label public reads, owner scoped reads and protected mutations. The browser must not have direct arrows that award points, deduct wallet value, consume vouchers or confirm merchant redemptions. Those mutations pass through authenticated Cloud Functions and are committed atomically.

The architecture artifact can be one draw.io page exported as PDF or PNG. Add its accessible link to the System Architecture row in SRS Section 1.5.
