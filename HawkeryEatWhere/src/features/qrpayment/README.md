# QR payment module

All purchases, balances, points and vouchers are simulated. No real money or official CDC value moves. Feature CSS follows the supplied UI references with the shared cream background and palette. Components expose feature class names in each TSX file for styling.

## Configuration

The existing Firebase environment configuration and authenticated app shell are required. Set VITE_USE_REAL_FUNCTIONS to true or 1 to select the trusted callables and Firestore reads. Other values select the local development stub. Stub data resets on reload and is not a security boundary. Real mode persists committed records in Firestore.

Build the functions workspace with npm run build from the functions folder. The existing Firebase configuration points to that workspace. Deploying Functions or rules is a separate team action and was not performed here.

Linking a wallet seeds simulated general and supermarket balances of 300 SGD each, with expiry one year later. These values belong to the trusted wallet seed. Linking again does not replenish the wallet. Stub mode also provides the demo meal voucher, entered as demo-meal, worth simulated 1 SGD. Real vouchers must already be issued under the owner vouchers collection by a trusted rewards operation.

The internal purchase cap is fixed at 1000 SGD and is not shown or editable in checkout. The backend and local stub cap every new purchase independently of any caller supplied limit. Pending committed requests retain replay behavior. All amounts are integer cents. The earning rate is POINTS_PER_SGD in money.ts and is 1.5 points per SGD, rounded down once per purchase. For example, SGD 10 earns 15 points and SGD 8.50 earns 12 points. Existing receipts and awarded balances are not recalculated.

The legacy VITE_FORCE_CDC_LINK_PROMPT flag no longer changes Scan QR entry. Link invitations open explicitly from CDC Wallet so wallet loading cannot interrupt a camera permission decision.

## Flow and ownership

Camera access starts when the Scan QR tab opens. The bottom navigation is hidden until Back returns to Home. CDC Wallet opens wallet content separately. The customer scanner has no Stop camera control or manual entry. Unknown QR payloads keep scanning. Permission failure or the twenty second timeout returns Home with a camera access warning. The merchant catalogue uses HEW-MERCHANT followed by a colon and an opaque identifier. Embedded admin scanners retain manual payload input.

A recognised merchant opens checkout directly. The merchant identity, editable order amount, exact CDC amount, other payment method, totals and confirmation slider share one page. General CDC is allocated first, followed by supermarket CDC only at eligible merchants. No balance changes before the final slide. A failed request remains pending, its identifier and payload are retained in owner scoped session storage for retry across tab changes and reloads. Editing a pending request is disabled to avoid creating a second purchase after an uncertain network outcome. Storage disabled by browser policy limits recovery to the mounted component.

The Function revalidates all inputs and owner voucher eligibility. One Firestore transaction writes the wallet deduction and event, purchase, receipt, points and point event, voucher consumption and request marker. Expired CDC cannot be spent. Owner reads are permitted by rules, all client writes remain denied. The progress hook receives the same Firestore transaction. Trails and rewards must provide their progress rules through this hook at integration. Until then no progress is awarded.

CDC QR is a separate screen reached from the wallet. Generate QR explicitly authorizes the selected category and exact amount through a trusted Function. Generation alone does not deduct balances. A merchant must confirm redemption before the atomic purchase transaction commits.

## Acceptance and checks

Set VITE_USE_REAL_FUNCTIONS and VITE_USE_REAL_CENTRE_DATA to false when running local frontend tests. Run npm test for the frontend regression and payment suites. Run npm run test:qrpayment for the focused payment checks. Run npm run lint and npm run build for frontend verification. Build the functions workspace before npm run test:firestore, which starts the local Auth, Firestore and Functions emulators.

Acceptance scenarios include unknown merchant rejection, manual fallback, merchant cancellation, nonpositive and fractional cent rejection, category restricted CDC, excessive CDC rejection, summary cancellation without changes, confirmed purchase receipt, exact wallet deduction, points credited once, retry replay without duplicate records, voucher use once, owner isolation, atomic rollback, QR authorization without deduction, protected merchant access, expired and replaced QR rejection, simultaneous redemption without duplicate charges and live customer completion.

Camera decoding and permissions need final checks on physical mobile Chrome and Safari. The CDC merchant and customer screens are checked at mobile widths. Physical camera decoding still requires device verification. The semantic markup includes labels, status messages, native controls and headings.

## Single page checkout

Checkout shows the merchant, amount, CDC switch, payment method, total, CDC applied, remaining amount and Hawker Points. The exact CDC input appears in its own full width row below the switch only when enabled. The previous Demo only notice is removed. A small simulated label remains beside the total. Enabling CDC starts with the eligible amount and users may reduce it to any nonnegative cent amount. General CDC is used first and supermarket CDC is used only for eligible supermarket merchants. The remaining total uses the selected other method. CDC covering the full total needs no other method.

Debit or Credit Card, Google Pay, Apple Pay and PayNow appear with local vector icons in a compact bottom dialog. The up arrow rotates as the dialog opens. Selection, backdrop tap, close and Escape dismiss it, restore focus and retain checkout entries. Motion respects reduced motion preferences. These choices use the existing simulated other method allocation and never connect to payment providers or collect card details.

PayNow generates a local application QR for the remaining amount with a five minute deadline and countdown. This payload cannot initiate a bank payment. Use Simulate PayNow payment to acknowledge the demo before sliding to finish. Expired codes disappear and require regeneration. Editing order details or switching methods invalidates the prior authorization. Late QR generation results cannot replace the current code. Expiry is checked again after refreshing the wallet and before creating a new purchase request. The timer and demo acknowledgment belong to the mounted checkout, not a bank or a server payment status.

Validation runs on every edit. Empty, zero, negative, malformed, excessive and fractional cent amounts disable the slider. Invalid CDC amounts, a missing payment method and incomplete or expired PayNow authorization also disable it. A disabled slider is grey and cannot be moved or confirmed by pointer or keyboard. Inline status explains what needs correction. The bottom slider provides the only purchase confirmation. Drag from the left thumb fully right and release, or focus the slider and press End. Partial slides create no purchase. The server wallet check runs immediately before a new commit. Unavailable or changed balances require correction or retry. Once a commit has an uncertain outcome, the original request remains locked and can be replayed even after QR expiry or a failed wallet read, preventing duplicate purchases.

Acceptance covers direct checkout after scanning, exact partial CDC payments, general and supermarket eligibility, full CDC coverage, invalid amounts, changed and expired balances, all four method choices, modal dismissal, partial slider movement, PayNow generation errors, expiry and regeneration, edited order invalidation and uncertain commit recovery. Browser preview checks use isolated local data so visual verification does not change account balances.

## Payment progress animations

Sliding a valid checkout opens a dedicated processing screen while fresh balance checks and the purchase commit run. The three supplied local Lottie JSON files map to processing, success and failure. The lightweight Lottie player and progress screen load when needed. Loading loops until the operation finishes, while success and failure play once. Reduced motion shows a static frame and players are destroyed when their screen is replaced. Text status remains available if an animation file cannot load.

Success appears only after the purchase operation succeeds and View receipt opens the stored receipt. Failure offers Back to checkout. Uncertain commits keep their original locked request for slide to retry, preventing a second purchase. Failures before a commit allow editing again. A failed receipt callback can be retried without another purchase. These screens remain explicitly simulated.

The shared points rate and purchase cap affect trusted Functions as well as checkout. Build and deploy commitSimulatedPurchase and redeemCdcQr together so normal checkout and merchant CDC redemption use the same rate. No deployment occurs during local verification.

## Receipt, errors and camera recovery

Checkout and camera errors use a modal popup with OK and Escape dismissal. CDC QR amount validation and merchant errors appear inline. Payment completion opens a paper style receipt, and its top left cross returns Home. The receipt shows the merchant and stall, Singapore timestamp, total, used payment sources, awarded Hawker Points and the complete transaction identifier labelled Receipt No. Only nonzero payment sources appear. Monospace amounts, dashed rules and a serrated paper edge follow the supplied receipt reference. The small simulated payment notice remains. No item details, taxes or payment credentials are invented. The CDC amount expands in a separate input below the checkout toggle.

The scanner owns and cleans up each acquired media stream, including late startup responses. Camera preview autoplays inline and muted. On failure, dismiss the popup and use Start camera to retry. Browser camera permission is required. The camera requires HTTPS or localhost. On Brave, allow Camera in the localhost site settings if the popup reports denied access. Mac privacy settings may also need camera access enabled for Brave.

## CDC Wallet navigation

The Wallet main screen opens the General tab, alongside General CDC and Supermarket CDC. General shows an animated payment card, the saved default payment method and all merchant transactions. The two CDC tabs retain their individual coin jars and balances. Each tab shows its own unexpired balance, expiry date, jar fill and credit and deduction history. Switching categories resets history to the five recent entries. Arrow keys, Home and End switch keyboard focus and the selected tab. The jar fills relative to recorded credits for the selected category, with up to 36 decorative coins. Coins animate into place and respect reduced motion preferences. An unlinked wallet shows an empty jar, a centered explanation and a link button. Loading and unavailable wallets keep distinct messages. History follows the points history layout, showing five recent entries with View all and View less controls when more entries exist. Receipt links remain available for matching purchases. Only the activity region scrolls, the balance and header remain fixed. The settings icon opens separate General CDC and Supermarket CDC details with clearly labelled expiry dates and an Unlink CDC Wallet action. Wallet identifiers and manual refresh are hidden. Generate CDC QR is above transaction history on the main linked wallet view. Selecting a purchase in history opens its digital receipt.

## Demo merchant QR

Open `/demo-merchant-m2.png` on the running app, or display or print `public/demo-merchant-m2.png` on another device. The image encodes `HEW-MERCHANT:m2`, which resolves to Uncle Lim Chicken Rice at stall 02-12 in Chinatown Complex. It contains only the simulated merchant identifier. Check the identified merchant and enter the purchase amount directly on checkout.

For a local demo, set `VITE_USE_REAL_FUNCTIONS=false` and restart Vite. Sign in, open Scan QR, allow camera access and scan the image. Check the merchant, enter an amount such as SGD 5.00, choose an exact CDC amount and a demo payment method if needed, then slide to confirm on the same page. Check the receipt and wallet history. Stub purchases reset on reload. Camera access requires HTTPS or localhost. This QR does not transfer money or official CDC value.

## CDC linking and camera torch

Unlinked users enter the camera scanner directly. The wallet icon at the bottom right opens CDC Wallet, where Link CDC Wallet opens the invitation explicitly. Not now returns to scanning. Direct Wallet entry and wallet consent do not require camera access. Wallets are not created automatically when entering the scanner. Legacy dismissal records remain compatible with older app versions but no longer govern camera entry.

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

Checkout reads the wallet from the server when sliding to confirm payment. A failed fresh check blocks a new payment until retry. A changed or unlinked balance clears the CDC allocation and returns the user to payment editing before a new commit. An uncertain pending request keeps its original identifier and may still be retried if a wallet read fails, because the backend can replay an already committed result. The backend transaction independently rechecks balances, expiry, eligibility and link status before any new CDC deduction. Stub mode follows the same unlink and relink behavior in memory.

The Functions entry point now exports the implemented purchase handler in place of the prior placeholder. Deploy linkHouseholdWallet, unlinkHouseholdWallet and commitSimulatedPurchase together before using unlinking with persistent payments. No Firestore Rule change is required.

## CDC QR screen

The CDC QR screen has its own wallet style header and back arrow, with no scanner, checkout controls, payment refresh button or duplicate page title. General CDC and Supermarket CDC tabs show their own unexpired balances. Switching categories clears the entered amount and old QR code. The amount label is CDC Amount to Redeem, followed by the currency in parentheses, and the generated code has a centered Show QR Code to Merchant to redeem instruction. The small simulated label remains beside the balance.

Balance Remaining identifies the selected category balance. Input validation runs on every edit and shows an animated message below the input instead of a modal. Generate QR requires a valid positive amount within the available balance. The generated code appears above the input with an outline and its authorized amount. The existing qrcode library renders the opaque server token. Legacy display codes cannot authorize redemption.


## Simulated CDC merchant redemption

The existing admin account with email admin@email.com can switch from Home into merchant mode after a trusted administrator grants the cdcMerchant custom claim. The backend checks both the authenticated token claim and the current Firebase Auth account email and claims on every merchant operation. A client supplied email or profile field cannot grant access. Revoking the claim in Auth immediately blocks new merchant operations, even when an old token still contains it.

Merchant mode reuses the normal camera scanner, torch and manual fallback, with a separate CDC token decoder. The admin scans the customer code, reviews its amount and category, then chooses Confirm redemption. General CDC uses the existing simulated Uncle Lim Chicken Rice merchant. Supermarket CDC uses the existing Market Pantry Supermarket merchant. These fixed mappings keep the prototype within the current merchant catalogue. Add merchant onboarding only when distinct merchant accounts are required.

The createCdcQr callable checks the current wallet and writes an opaque token and owner status. Codes expire and hide after one minute. Regenerate QR replaces the old code and starts a fresh one minute authorization, including when the amount is unchanged. Generating a new code invalidates the prior code for that account. Editing the amount, switching category or leaving the mounted page attempts cancellation. Network failure may prevent cancellation, so the server always enforces expiry and current authorization. Unlinking cancels a pending or scanned code atomically, and relinking does not restore that code.

The inspectCdcQr callable atomically marks a current pending or scanned authorization as scanned and reveals only the authorized amount, category and simulated merchant to the admin. The redeemCdcQr callable derives the owner and allocation from trusted records. It uses the existing atomic purchase transaction and a reserved request identifier. Concurrent scans and retries return the committed result without another deduction. Wallet, history, receipt, points and customer completion status update together. Rejected payments change none of those records. The owner listens to the protected active status document. Merchant preview marks the code scanned, hides its QR and shows the existing loading Lottie animation while awaiting merchant confirmation. Confirmed completion uses the normal success animation and View receipt action. Server rejected confirmation uses the failure animation. Expiry and connection loss use the same failure artwork with a status unavailable heading because a completed transaction may not yet have reached the browser. Keep the customer QR page open for live feedback.

The cdcQrTokens collection is inaccessible to all clients. Only the owner can read the active cdcQrPayments status under their user record. Clients cannot write either collection. Only one pending authorization is active per account. Token cleanup and official CDC integration remain outside the prototype scope. This flow requires real Functions mode and deployed rules, the temporary local stub does not support payments between devices.

## Merchant deployment and account setup

Build the Functions workspace, then deploy createCdcQr, cancelCdcQr, inspectCdcQr and redeemCdcQr. Redeploy commitSimulatedPurchase and unlinkHouseholdWallet for reserved request identifiers and pending QR cancellation. Deploy firestore.rules for owner status reads. Keep VITE_USE_REAL_FUNCTIONS set to true for this flow.

Use trusted Firebase Admin application default credentials for the setup script in functions/scripts/set-cdc-merchant.cjs. Pass the intended Firebase project ID as its only argument. The script requires an existing enabled admin@email.com account, preserves other custom claims and grants cdcMerchant. It never creates an account or sets a password. Keep all administrator credentials outside the repository and outside browser environment variables. Firebase CLI sign in alone does not configure Admin SDK application default credentials.

After granting access, sign out and sign in again as admin@email.com. The Home screen then offers Switch to merchant mode. Return to user mode uses the standard back arrow. Test with a separate user session or device, authorize a small amount, scan it from merchant mode and confirm redemption. Verify the customer banner, category balance and wallet history. Retrying the same redemption must not deduct again.

A new status listener ignores cached older codes until Firestore confirms the server state. Notifications from a previous generation cannot clear a new code or display a false replacement warning. A code replaced from another active session still becomes unavailable. Deploy the updated createCdcQr callable to apply the one minute server expiry.


## Wallet General tab and payment preference

Wallet opens General by default on each entry. Its decorative card has a restrained entrance and floating animation, disabled for reduced motion. The existing bottom method selector changes the default among Debit or Credit Card, Google Pay, Apple Pay and PayNow. Saving displays pending and success feedback. A failed save retains the previous saved choice and allows selection again. Missing or unavailable preferences leave manual checkout selection available.

The authenticated client stores only defaultPaymentMethod at users/{uid}/preferences/payment. This preference uses Firestore in both local payment simulation and Functions modes. It stores no card number, bank account, payment token or real payment authorization. Firestore Rules permit only the owner to read and create or update this exact document with a supported method. Other profile and protected payment writes remain denied. The client checks the current authenticated owner and validates saved values before selecting them.

Checkout preselects the saved method for a new purchase. A method chosen manually during that purchase takes precedence, including when the preference read finishes later. Existing CDC allocation, PayNow authorization, explicit slider confirmation and duplicate safe retries remain required. Preferences never modify recorded purchases or receipts.

General lists all merchant purchases returned by the owner transaction service, including purchases with no CDC allocation and history for users without a linked CDC wallet. The list scrolls independently and is not limited to five entries. Loading, empty and unavailable states remain distinct. Selecting a row reads its persisted receipt snapshot. Closing a history receipt returns to Wallet, while closing a new checkout receipt continues to return Home.

Deploy the updated firestore.rules before using saved payment preferences in the live app. No Functions change is required for this feature. Local verification includes the frontend payment suite, Firestore preference persistence after signing in again, invalid value and cross account access rejection, method overrides and stored receipt navigation.


## General reward vouchers and supermarket redemption

Checkout reads available HawkeryEatWhere General Vouchers from the signed in owner Firestore records. Used, expired and supermarket reward vouchers are excluded. The banner and native selection sheet reuse payment method styles. Its label shows the available voucher count and the selected voucher appears beneath it. Both checkout selector arrows point down when closed and up when open. Empty results show No vouchers available. A failed read shows Vouchers unavailable with retry and leaves other payment options usable.

One selected general voucher applies before CDC. Its applied value is the smaller of its saved face value and the order amount. Unused value is forfeited because each voucher can be consumed only once. Remaining payment never becomes negative. Checkout shows the voucher and CDC breakdown with one remaining payable total. Changing the selection resets CDC allocation and PayNow authorization so the user reviews the new amounts. A fully covered positive order needs no other payment method. A separate Total row is omitted, while the simulated payment notice stays visible. The stored purchase retains the original order amount and its exact allocation for receipts and points.

General voucher purchases always use the trusted purchase callable, including when ordinary purchases use the local stub. Persisted receipts remain readable in that mode. Set VITE_USE_REAL_FUNCTIONS to true for the complete persisted wallet and payment history. The backend checks ownership, category, expiry, applied value and single use inside the purchase transaction. A definitive voucher rejection unlocks checkout for review. Uncertain network failures retain the original request for safe retry.

In Rewards, Wallet cards open voucher details. Only an available supermarket voucher offers Redeem Voucher. That action replaces its artwork with a QR banner for the complete saved value inside the same detail dialog. It does not consume the voucher. The server issues an opaque supermarket reward code valid for three minutes. Regeneration replaces the prior code. Leaving cancels the matching authorization when the network is available, and server expiry still applies if cancellation fails. Only server confirmed updates show completion. Disconnection, replacement and expiry hide the code and allow a fresh authorization.

The existing admin merchant screen now offers CDC merchant and Supermarket merchant. Both require the existing cdcMerchant custom claim and the current admin account checks. Supermarket mode accepts only supermarket reward QR payloads, previews the trusted voucher value and requires Confirm redemption. All supermarket brands share the existing simulated Market Pantry Supermarket record. This is a prototype mapping, not a live store integration. The authorized QR purchase, voucher consumption, receipt and points commit together. Repeated or concurrent requests for the same token return the first result. Supermarket reward vouchers cannot enter ordinary merchant checkout.

The scanner requests the environment camera at an ideal 1280 by 720 resolution. It requests continuous focus only when supported and keeps scanning if focus control fails. The existing ZXing decoder uses TRY_HARDER and retries after 100 milliseconds rather than its default 500 milliseconds. The already installed ZXing library is declared directly because scanner hints import its enum. The frame remains a visual guide and decoding validates the complete camera image. Keep the white QR border visible, hold steady and move farther away when the image is blurry. Entering Scan QR starts the camera automatically. The fullscreen customer scanner has no Stop camera control or manual entry. Denied or unavailable access returns the user to Home with a camera access warning. An unanswered camera request times out after twenty seconds and follows the same path. Leaving stops the camera and ignores late permission results. Reentering retries camera access. Embedded admin scanners retain their existing camera controls and manual input. Real device sensitivity still depends on focus, glare, light and camera capabilities.

Build Functions and deploy commitSimulatedPurchase, redeemCdcQr, createVoucherQr, cancelVoucherQr, inspectVoucherQr and redeemVoucherQr with the updated frontend. Existing Firestore owner read rules cover voucher state, while the default deny keeps voucherQrTokens inaccessible to clients. No rules or data migration is required. No deployment is performed by local verification.

Run npm run test:qrpayment for checkout, scanner, voucher details and voucher service checks. Run npm run test:firestore after the Functions build for trusted transaction and ownership checks. Emulator test files run sequentially because the reward checks clear their shared Firestore database. Browser UAT should cover 360 and 430 pixel layouts, an empty general voucher list, a smaller order fully covered by one voucher, mixed voucher and CDC payment, supermarket QR generation, admin confirmation, customer completion and repeat rejection. Use emulated accounts for transaction UAT and physical phones for focus and glare checks.


## CDC QR generation feedback

General CDC and Supermarket CDC generation show a small spinner inside the disabled Generate QR button while server authorization and QR image creation are pending. The existing spinner respects reduced motion preferences. Each ready code displays seconds remaining until the server issued expiry, updating once per second. Expired codes are hidden and can be regenerated. Failed generation removes the spinner and preserves retry.

Rewards now explains that points expire on 31 December each year and directs users to the membership icon for the other tiers. The membership banner behavior is unchanged.


## Merchant review and transaction animations

CDC and supermarket reward voucher QR flows reuse PaymentProgress and its existing MoneyTransferAnimation, PaySuccessAnimation and PaymentFailedAnimation assets. QrRedemptionProgress shares owner checked receipt retrieval and retry. CDC uses the full payment screen. Supermarket reward redemption keeps the same animation inside its existing voucher banner. Loading, success and failure do not issue a purchase from the customer browser. The merchant confirmation Function remains the only commit path.

Receipts embedded in voucher or points history banners use the outer dialog close button. Standalone receipts retain their own return button. The shared receipt shows earned points and Total Hawker Points as the balance before purchase plus the points earned, equal to the balance after purchase. Both balances are saved atomically with the receipt by the shared purchase function and mirrored in local simulation. Historical receipts recover their original balance from the matching purchase point event. Missing historical data displays Unavailable and never uses the current balance as a substitute. No existing records are rewritten.

Successful merchant inspection sets a trusted scanned state. Inspection alone changes no wallet balance, voucher usage or points. The customer hides the QR and waits for acceptance. A committed purchase supplies the receipt identifier atomically with owner completion. Duplicate callbacks do not repeat completion. A failed receipt read preserves confirmed success and retries only the receipt read. Closing during merchant review requests cancellation, while an already committed result remains valid.

Definitive validation or balance conflicts mark the matching authorization failed only after checking the purchase marker in a transaction. A concurrent committed purchase always wins over a failure notification. Internal or transport errors do not mark a charge failed. The customer shows status unavailable for disconnected or expired authorizations and advises checking account records before generating another code. A later confirmed completion can replace that uncertain state. Cached status updates never assert success.

New supermarket reward authorizations last 180 seconds. Existing authorizations retain their original expiry. CDC authorizations remain 60 seconds. The server checks expiry on preview and atomic confirmation, including while waiting for the merchant.

ERR_BLOCKED_BY_CLIENT means the browser blocked a request. The captured Firestore Listen Channel requests are used for customer status updates. Brave Shields or a content blocking extension are possible causes, but the error alone cannot identify the blocker. Check filtering for this site, allow the app Firestore requests and reload. Blocking an owner listener can hide confirmation after a merchant has already committed. Do not repeat a transaction merely because an update failed to arrive. No browser security setting is changed by the application.
