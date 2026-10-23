# QR payment module

All purchases, balances, points and vouchers are simulated. No real money or official CDC value moves. Feature CSS follows the supplied UI references with the shared cream background and palette. Components expose feature class names in each TSX file for styling.

## Configuration

The existing Firebase environment configuration and authenticated app shell are required. Set VITE_USE_REAL_FUNCTIONS to true or 1 to select the trusted callables and Firestore reads. Other values select the local development stub. Stub data resets on reload and is not a security boundary. Real mode persists committed records in Firestore.

Build the functions workspace with npm run build from the functions folder. The existing Firebase configuration points to that workspace. Deploying Functions or rules is a separate team action and was not performed here.

Linking a wallet seeds simulated general and supermarket balances of 300 SGD each, with expiry one year later. These values belong to the trusted wallet seed. Linking again does not replenish the wallet. Stub mode also provides the demo meal voucher, entered as demo-meal, worth simulated 1 SGD. Real vouchers must already be issued under the owner vouchers collection by a trusted rewards operation.

The configurable purchase limit defaults to simulated 1000 SGD. The backend accepts an explicit limit up to simulated 99999.99 SGD and independently validates the amount and allocation. All amounts are integer cents. The earning rate is POINTS_PER_SGD in money.ts and defaults to one point per SGD, rounded down once per purchase.

Set VITE_FORCE_CDC_LINK_PROMPT to true and restart Vite to show the invitation on every Scan QR entry for an unlinked account, ignoring saved dismissals. The default is false. Not now still closes the current invitation, and existing wallets still skip it. Returning the flag to false restores the saved dismissal. This flag does not reset wallets or replenish balances.

## Flow and ownership

Camera access starts when the Scan QR tab opens. The bottom navigation is hidden until Back returns to Home. CDC Wallet opens wallet content separately. Align the Merchant QR inside the frame to scan. Stop camera reveals manual merchant entry when needed. Unknown QR payloads keep scanning. Permission failure or the twenty second timeout leaves manual entry available. The merchant catalogue uses HEW-MERCHANT followed by a colon and an opaque identifier. Manual identifiers m1, m2 and m3 resolve the demo merchants.

The user confirms the merchant, enters an amount, allocates general CDC, supermarket CDC when eligible, a voucher and another simulated method. The remainder is declared as separately paid simulated cash. Review purchase performs no write. Confirm simulated purchase calls the foundation operation provider. A failed request remains pending, its identifier and payload are retained in owner scoped session storage for retry across tab changes and reloads. Editing a pending request is disabled to avoid creating a second purchase after an uncertain network outcome. Storage disabled by browser policy limits recovery to the mounted component.

The Function revalidates all inputs and owner voucher eligibility. One Firestore transaction writes the wallet deduction and event, purchase, receipt, points and point event, voucher consumption and request marker. Expired CDC cannot be spent. Owner reads are permitted by rules, all client writes remain denied. The progress hook receives the same Firestore transaction. Trails and rewards must provide their progress rules through this hook at integration. Until then no progress is awarded.

Generate CDC QR encodes only a simulated display amount. It has no purchase operation or Firestore write dependency. Displaying it never deducts balances or consumes vouchers.

## Acceptance and checks

Run npm test for the frontend regression and payment suites. Run npm run test:qrpayment for the focused payment checks. Run npm run lint and npm run build for frontend verification. Build the functions workspace before npm run test:firestore, which starts the local Auth, Firestore and Functions emulators.

Acceptance scenarios include unknown merchant rejection, manual fallback, merchant cancellation, nonpositive and fractional cent rejection, category restricted CDC, excessive CDC rejection, summary cancellation without changes, confirmed purchase receipt, exact wallet deduction, points credited once, retry replay without duplicate records, voucher use once, owner isolation, atomic rollback and display QR without a commit.

Camera decoding and permissions need final checks on physical mobile Chrome and Safari. Responsive layout, contrast and touch targets require verification after the UI team supplies CSS. The semantic markup includes labels, status messages, native controls and headings.

## Checkout screens

Confirm the order amount on its own screen before choosing payment allocation. The next screen shows the CDC vouchers switch and eligible available balance directly below it. The switch applies up to the remaining payable amount, and Change CDC amount opens the exact cent split panel. Reward vouchers and other payment method allocation open separate panels. Review purchase still requires a separate confirmation before any trusted commit. The cream background and shared palette remain in use.

## Current checkout presentation

Checkout no longer offers reward vouchers or a cash selector. The available method choices are Apple Pay, PayNow and Card, each a demo choice using the existing other method allocation. They do not connect to a live payment provider. Repeated simulated labels are removed at the user request, a brief demo only notice remains. The local development wallet seed matches the backend at 300 SGD general CDC and 300 SGD supermarket CDC and is created only after linking is confirmed. This does not replenish existing persisted Firebase balances.

Confirm payment uses a compact breakdown and a slider. Drag from the left thumb fully right and release to confirm. Keyboard users can move the focused slider fully right, including using End, to confirm. Partial slides create no purchase. The top left back arrow returns to payment editing before submission. A pending uncertain result keeps editing locked until the same request is retried.

## Receipt, errors and camera recovery

Errors use a modal popup with OK and Escape dismissal. Payment completion opens only a compact receipt, and its top left cross returns Home. The checkout CDC toggle now applies the eligible amount directly, there is no separate amount editor.

The scanner owns and cleans up each acquired media stream, including late startup responses. Camera preview autoplays inline and muted. On failure, dismiss the popup and use Start camera to retry. Browser camera permission is required. The camera requires HTTPS or localhost. On Brave, allow Camera in the localhost site settings if the popup reports denied access. Mac privacy settings may also need camera access enabled for Brave.

## CDC Wallet navigation

The wallet main screen has General CDC and Supermarket CDC tabs above the coin jar. Each tab shows its own unexpired balance, expiry date, jar fill and credit and deduction history. Switching categories resets history to the five recent entries. Arrow keys, Home and End switch keyboard focus and the selected tab. The jar fills relative to recorded credits for the selected category, with up to 36 decorative coins. Coins animate into place and respect reduced motion preferences. An unlinked wallet shows an empty jar, a centered explanation and a link button. Loading and unavailable wallets keep distinct messages. History follows the points history layout, showing five recent entries with View all and View less controls when more entries exist. Receipt links remain available for matching purchases. Only the activity region scrolls, the balance and header remain fixed. The settings icon opens separate General CDC and Supermarket CDC details with clearly labelled expiry dates and an Unlink CDC Wallet action. Wallet identifiers and manual refresh are hidden. Generate CDC QR is above transaction history on the main linked wallet view. Selecting a purchase in history opens its digital receipt.

## Demo merchant QR

Open `/demo-merchant-m2.png` on the running app, or display or print `public/demo-merchant-m2.png` on another device. The image encodes `HEW-MERCHANT:m2`, which resolves to Uncle Lim Chicken Rice at stall 02-12 in Chinatown Complex. It contains only the simulated merchant identifier. Enter the purchase amount in the app after confirming the merchant.

For a local demo, set `VITE_USE_REAL_FUNCTIONS=false` and restart Vite. Sign in, open Scan QR, allow camera access and scan the image. Confirm the merchant, enter an amount such as SGD 5.00, choose CDC or a demo payment method, review and slide to confirm. Check the receipt and wallet history. Stub purchases reset on reload. Camera access requires HTTPS or localhost. This QR does not transfer money or official CDC value.

## CDC linking and camera torch

Unlinked users see a link invitation when wallet retrieval succeeds on entering the Scan QR tab. Not now keeps scanning available and remembers dismissal for the signed in account in browser local storage across tab visits and browser sessions. Clearing site data resets this choice. If browser storage is blocked, dismissal lasts only while the screen stays mounted. The wallet icon at the bottom right opens the wallet, where Link CDC Wallet can reopen the invitation. Existing wallets skip the invitation. Wallets are no longer created automatically when entering the scanner.

Link CDC Wallet shows a brief opening spinner, then a simulated consent screen with three required, checked and disabled permissions. Cancel returns to scanning without linking. Confirm and link calls the existing owner scoped wallet service and shows a loading spinner for at least 2.2 seconds. Only a successful service result shows congratulations, both linked category balances and confetti. The screen returns to scanning after six seconds, or immediately through Start scanning. A failed request remains on consent with a retry message. The service keeps repeated links idempotent and does not replenish an existing wallet. Local stub data still resets on reload. Firebase mode requires deployment of the exported linkHouseholdWallet callable and owner read rules. This screen never connects to an official CDC account or Google authentication.

The torch icon is at the bottom left. It remains disabled until the active camera advertises torch control. Unsupported cameras and browsers keep the button disabled. Toggling applies the camera track torch constraint, and releasing the camera stops its torch. A hardware error disables torch without stopping scanning. Opening linking or wallet screens releases the scanner camera. Confetti and spinner animation respect reduced motion preferences.

Focused verification uses vitest run tests/cdcLink.test.tsx tests/qrpaymentUi.test.ts tests/qrpayment.test.ts with the payment and centre data flags set to false. Check first use, cancelling, required permissions, failed linking and retry, the success redirect, reopening an existing wallet, supported and unsupported torch controls and camera cleanup. Physical mobile torch and permissions still need device testing.

## Wallet persistence and security

With VITE_USE_REAL_FUNCTIONS set to true, Firestore stores the two integer cent balances and their expiry dates at users/{uid}/wallet/cdc. Firestore Rules allow only the owner to read this document and deny client writes. Authenticated Cloud Functions derive the owner from the verified session, create both balances together and atomically deduct purchases with their history and receipts. Linking an existing wallet returns its stored balances without replenishment. This remains a simulated household wallet, not an official CDC account connection. The Functions source and rules require deployment separately. Local stub mode keeps its wallet in memory and does not persist balances across reloads.

## Wallet linking deployment

Use the Node version specified in functions/package.json. From the frontend root, install the locked backend dependencies with npm ci --prefix functions, then build with npm run build --prefix functions. The configured entry point is functions/lib/functions/src/index.js. Failed builds do not emit new JavaScript.

Sign into Firebase CLI with an account permitted to deploy to the intended project. Deploy the wallet callables and purchase handler with npx firebase deploy --project hawkeryeatwhere-sc2006 --only functions:linkHouseholdWallet,functions:unlinkHouseholdWallet,functions:commitSimulatedPurchase. The client currently uses us-central1. Confirm that region in the deployment output. This command does not deploy Firestore Rules or unrelated Functions.

For local verification, build Functions first, then run the existing Firebase emulators command for the demo project with Auth, Firestore and Functions. Select the wallet linking and owner reads allowed tests in tests/functionsContract.test.ts to check the linking callable and its access boundaries independently of the purchase Functions.

Firebase token refresh also requires the Token Service API in the web API key allowlist. Deploying the callable does not resolve an API_KEY_SERVICE_BLOCKED authentication error.

## Unlinking and fresh payment checks

Unlink CDC Wallet requires confirmation and calls the authenticated unlinkHouseholdWallet Function. It marks the protected wallet unlinked without deleting its remaining balances, expiry dates or transaction records. Existing records without the linked field remain compatible. Relinking restores the same balances without a new credit or changed expiry. CDC QR generation and category history are hidden while unlinked. Client writes remain denied by the existing Firestore Rules.

Checkout reads the wallet from the server when confirming the amount, reviewing the purchase and confirming payment. A failed fresh check blocks a new payment until retry. A changed or unlinked balance clears the CDC allocation and returns the user to payment editing before a new commit. An uncertain pending request keeps its original identifier and may still be retried if a wallet read fails, because the backend can replay an already committed result. The backend transaction independently rechecks balances, expiry, eligibility and link status before any new CDC deduction. Stub mode follows the same unlink and relink behavior in memory.

The Functions entry point now exports the implemented purchase handler in place of the prior placeholder. Deploy linkHouseholdWallet, unlinkHouseholdWallet and commitSimulatedPurchase together before using unlinking with persistent payments. No Firestore Rule change is required.
