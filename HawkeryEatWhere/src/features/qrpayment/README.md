# QR payment module

All purchases, balances, points and vouchers are simulated. No real money or official CDC value moves. Feature CSS follows the supplied UI references with the shared cream background and palette. Components expose feature class names in each TSX file for styling.

## Configuration

The existing Firebase environment configuration and authenticated app shell are required. Set VITE_USE_REAL_FUNCTIONS to true or 1 to select the trusted callables and Firestore reads. Other values select the local development stub. Stub data resets on reload and is not a security boundary. Real mode persists committed records in Firestore.

Build the functions workspace with npm run build from the functions folder. The existing Firebase configuration points to that workspace. Deploying Functions or rules is a separate team action and was not performed here.

Linking a wallet seeds simulated general and supermarket balances of 300 SGD each, with expiry one year later. These values belong to the trusted wallet seed. Linking again does not replenish the wallet. Stub mode also provides the demo meal voucher, entered as demo-meal, worth simulated 1 SGD. Real vouchers must already be issued under the owner vouchers collection by a trusted rewards operation.

The configurable purchase limit defaults to simulated 1000 SGD. The backend accepts an explicit limit up to simulated 99999.99 SGD and independently validates the amount and allocation. All amounts are integer cents. The earning rate is POINTS_PER_SGD in money.ts and defaults to one point per SGD, rounded down once per purchase.

## Flow and ownership

Camera access starts when the Scan QR tab opens. The bottom navigation is hidden until Back returns to Home. CDC Wallet opens wallet content separately. Skip scanning opens a simulated payment form for the named demo merchant. Unknown QR payloads keep scanning. Permission failure or the twenty second timeout leaves manual entry available. The merchant catalogue uses HEW-MERCHANT followed by a colon and an opaque identifier. Manual identifiers m1, m2 and m3 resolve the demo merchants.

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

Checkout no longer offers reward vouchers or a cash selector. The available method choices are Apple Pay, PayNow and Card, each a demo choice using the existing other method allocation. They do not connect to a live payment provider. Repeated simulated labels are removed at the user request, a brief demo only notice remains. The local development wallet seed is temporarily 200 SGD general CDC with zero supermarket CDC and links on first access. This does not replenish existing persisted Firebase balances.

Confirm payment uses a compact breakdown and a slider. Drag from the left thumb fully right and release to confirm. Keyboard users can move the focused slider fully right, including using End, to confirm. Partial slides create no purchase. The top left back arrow returns to payment editing before submission. A pending uncertain result keeps editing locked until the same request is retried.

## Receipt, errors and camera recovery

Errors use a modal popup with OK and Escape dismissal. Payment completion opens only a compact receipt, and its top left cross returns Home. The checkout CDC toggle now applies the eligible amount directly, there is no separate amount editor.

The scanner owns and cleans up each acquired media stream, including late startup responses. Camera preview autoplays inline and muted. On failure, dismiss the popup and use Start camera to retry. Browser camera permission is required. The camera requires HTTPS or localhost. On Brave, allow Camera in the localhost site settings if the popup reports denied access. Mac privacy settings may also need camera access enabled for Brave.

## CDC Wallet navigation

The wallet main screen shows the remaining unexpired CDC total and a combined credit and deduction history. Only the activity region scrolls, the balance and header remain fixed. The settings icon opens household details, separate general and supermarket balances, expiry information, refresh and QR generation. Selecting a purchase in history opens its digital receipt.
