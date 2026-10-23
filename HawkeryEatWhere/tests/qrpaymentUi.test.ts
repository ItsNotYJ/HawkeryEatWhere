// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BrowserQRCodeReader } from '@zxing/browser'
import ScanAndPay from '../src/features/qrpayment/ScanAndPay'
import GenerateCdcQr from '../src/features/qrpayment/GenerateCdcQr'
import QRPaymentScreen from '../src/features/qrpayment/QRPaymentScreen'
import { linkHouseholdWallet, unlinkHouseholdWallet, listWalletEvents, readWallet } from '../src/features/qrpayment/cdcWalletService'
import { readPendingPurchase } from '../src/features/qrpayment/pendingPurchase'

const { commit, generate, refreshWallet, createQr, cancelQr, watchQr, inspectQr, redeemQr, merchantAccess } = vi.hoisted(() => ({ commit: vi.fn(), generate: vi.fn(), refreshWallet: vi.fn(), createQr: vi.fn(), cancelQr: vi.fn(), watchQr: vi.fn(), inspectQr: vi.fn(), redeemQr: vi.fn(), merchantAccess: vi.fn() }))
vi.mock('../src/features/qrpayment/cdcQrService', () => ({ createCdcQr: createQr, cancelCdcQr: cancelQr, watchCdcQr: watchQr, inspectCdcQr: inspectQr, redeemCdcQr: redeemQr, hasMerchantAccess: merchantAccess }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'ui-user' } }, firebaseApp: null }))
vi.mock('../src/contract/provider', () => ({ getOperations: () => ({ commitSimulatedPurchase: commit }) }))
vi.mock('qrcode', () => ({ default: { toDataURL: generate } }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLElement
let root: Root
beforeEach(async () => {
  vi.stubGlobal('navigator', Object.create(navigator, {
    userAgent: { value: navigator.userAgent },
    platform: { value: navigator.platform },
    mediaDevices: { value: { getUserMedia: vi.fn(() => new Promise(() => {})) } },
  }))
  commit.mockReset(); generate.mockReset(); refreshWallet.mockReset().mockResolvedValue(wallet); sessionStorage.clear()
  generate.mockResolvedValue('data:image/png;base64,demo')
  createQr.mockReset().mockImplementation(async (amountCents, category) => ({ token: (category === 'general' ? 'a' : 'b').repeat(64), category, amountCents, status: 'pending', expiresAt: Date.now() + 60000 }))
  cancelQr.mockReset().mockResolvedValue(null); watchQr.mockReset().mockReturnValue(vi.fn())
  inspectQr.mockReset(); redeemQr.mockReset(); merchantAccess.mockReset().mockResolvedValue(false)
  await linkHouseholdWallet()
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals() })
const wallet = { generalCents: 10000, supermarketCents: 10000, generalExpiry: Date.now() + 365 * 86400000, supermarketExpiry: Date.now() + 365 * 86400000, householdId: 'simulated', simulated: true as const }
async function click(text: string) {
  const button = [...container.querySelectorAll('button')].find(b => b.textContent === text && (!b.closest('dialog') || b.closest('dialog')!.open))
  expect(button, text).toBeTruthy()
  await act(async () => button!.click())
}
async function input(id: string, value: string) {
  const field = container.querySelector<HTMLInputElement>(`#${id}`)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function submit() {
  await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
}
async function renderPay() { await act(async () => root.render(createElement(ScanAndPay, { wallet, refreshWallet, enabled: true, onCommitted: vi.fn().mockResolvedValue(undefined) }))) }
async function merchant(id = 'm2') {
  await input('merchant-id', id); await submit(); await click('Confirm merchant')
}

async function slideConfirm() {
  const slider = container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '100')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
    slider.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }))
  })
}

test('manual fallback rejects unknown QR and requires merchant confirmation before amount entry', async () => {
  await renderPay()
  await input('merchant-id', 'unknown'); await submit()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('not recognised')
  await click('OK')
  expect(container.querySelector('#merchant-id')).toBeTruthy()
  await input('merchant-id', 'm1'); await submit()
  expect(container.textContent).toContain('Supermarket merchant')
  expect(container.querySelector('#purchase-amount')).toBeNull()
  await click('Cancel')
  expect(container.querySelector('#merchant-id')).toBeTruthy()
  expect(commit).not.toHaveBeenCalled()
})
test('review validates amount and eligible balance, cancel preserves entries and commits nothing', async () => {
  await renderPay(); await merchant()
  await input('purchase-amount', '0'); await submit()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('greater than zero')
  await click('OK')
  await input('purchase-amount', '1.001'); await submit()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('At most two decimal')
  await click('OK')
  await input('purchase-amount', '10'); await submit()
  expect(container.querySelector('#purchase-amount')).toBeNull()
  expect(container.textContent).not.toContain('Change CDC amount')
  await click('Select payment methods›'); await click('PayNow›'); await click('Review purchase')
  expect(container.textContent).toContain('Confirm payment')
  expect(container.textContent).toContain('PayNow')
  expect(commit).not.toHaveBeenCalled()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to payment"]')!.click())
  await act(async () => container.querySelector<HTMLButtonElement>('.qr-order-display')!.click())
  expect(container.querySelector<HTMLInputElement>('#purchase-amount')!.value).toBe('10')
  expect(commit).not.toHaveBeenCalled()
})
test.each([false, true])('failure keeps the same request after remount when wallet refresh is unavailable, offline %j', async offline => {
  commit.mockResolvedValueOnce({ ok: false, error: { kind: 'internal' } }).mockResolvedValueOnce({ ok: true, result: { transactionId: 'txn', pointsEarned: 10, walletBalanceCents: 20000 } })
  await renderPay(); await merchant(); await input('purchase-amount', '10'); await submit(); await click('Select payment methods›'); await click('Card›'); await click('Review purchase')
  await slideConfirm()
  expect(container.textContent).toContain('Purchase not completed')
  const first = commit.mock.calls[0][0]
  expect(readPendingPurchase('ui-user')?.requestId).toBe(first.requestId)
  await act(async () => root.render(null)); await renderPay()
  if (offline) refreshWallet.mockRejectedValueOnce(new Error('offline'))
  else refreshWallet.mockResolvedValueOnce(null)
  await slideConfirm()
  expect(commit.mock.calls[1][0]).toEqual(first)
  expect(readPendingPurchase('ui-user')).toBeNull()
})
test('QR creation requires explicit authorization and validates live without a modal', async () => {
  const frozen = Object.freeze({ ...wallet })
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet: frozen, onBack: vi.fn() })))
  await input('qr-display-amount', '1.25')
  expect(createQr).not.toHaveBeenCalled()
  await click('Generate QR')
  expect(createQr).toHaveBeenCalledWith(125, 'general')
  expect(generate).toHaveBeenCalledWith(`HEW-CDC-PAY:v1:${'a'.repeat(64)}`)
  const image = container.querySelector('img')!
  expect(image.compareDocumentPosition(container.querySelector('#qr-display-amount')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(container.querySelector('.qr-generate-code strong')?.textContent).toContain('1.25')
  expect(container.querySelector('img')).toBeTruthy()
  await input('qr-display-amount', '201')
  expect(container.querySelector('img')).toBeNull()
  expect(container.textContent).toContain('exceeds the available CDC balance')
  expect(commit).not.toHaveBeenCalled()
  expect(frozen).toEqual(wallet)
})
test('CDC QR is separate from checkout and returns to the wallet with the standard arrow', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="CDC Wallet"]')!.click())
  await click('Generate CDC QR')
  expect(container.querySelector('h1')?.textContent).toBe('CDC QR')
  expect(container.querySelectorAll('h1')).toHaveLength(1)
  expect(container.querySelector('.qr-pay')).toBeNull()
  expect(container.querySelector('video')).toBeNull()
  for (const text of ['Scan and pay', 'Generate CDC QR', 'Refresh payment records', 'Demo only. No real money moves.', 'Display only.']) expect(container.textContent).not.toContain(text)
  expect(container.querySelector('label')?.textContent).toBe('CDC Amount to Redeem: (SGD)')
  const back = container.querySelector<HTMLButtonElement>('[aria-label="Back to CDC wallet"]')!
  expect(back.querySelector('path')?.getAttribute('d')).toBe('m15 5-7 7 7 7')
  await act(async () => back.click())
  expect(container.querySelector('h1')?.textContent).toBe('CDC Wallet')
})

test('CDC QR tabs use separate balances, clear old QR codes and reject expired or excessive amounts', async () => {
  const selectedWallet = Object.freeze({ ...wallet, generalCents: 10000, supermarketCents: 2500 })
  const onBack = vi.fn()
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet: selectedWallet, onBack })))
  expect(container.querySelector('.qr-generate-balance')?.textContent).toContain('100.00')
  await input('qr-display-amount', '30')
  await click('Generate QR')
  expect(createQr).toHaveBeenLastCalledWith(3000, 'general')
  await act(async () => container.querySelector<HTMLButtonElement>('#qr-generate-tab-supermarket')!.click())
  expect(container.querySelector<HTMLInputElement>('#qr-display-amount')!.value).toBe('')
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('.qr-generate-balance')?.textContent).toContain('25.00')
  await input('qr-display-amount', '30')
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('exceeds the available CDC balance')
  expect(container.querySelector('dialog[open]')).toBeNull()
  await input('qr-display-amount', '20')
  await click('Generate QR')
  expect(createQr).toHaveBeenLastCalledWith(2000, 'supermarket')
  expect(container.querySelector('.qr-generate-code p')?.textContent).toBe('Show QR Code to Merchant to redeem.')
  expect(container.textContent).not.toContain('Proposed')
  await act(async () => container.querySelector('#qr-generate-tab-supermarket')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(document.activeElement?.id).toBe('qr-generate-tab-general')
  await act(async () => container.querySelector<HTMLButtonElement>('#qr-generate-tab-supermarket')!.click())
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet: { ...selectedWallet, supermarketExpiry: 1 }, onBack })))
  expect(container.querySelector('.qr-generate-balance')?.textContent).toContain('0.00')
  expect(container.querySelector<HTMLInputElement>('#qr-display-amount')!.disabled).toBe(true)
  expect(container.querySelector('img')).toBeNull()
  expect(commit).not.toHaveBeenCalled()
})

test('a late QR generation result cannot replace the selected category QR', async () => {
  let finishOld: (value: string) => void = () => {}
  generate.mockImplementationOnce(() => new Promise<string>(resolve => { finishOld = resolve }))
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn() })))
  await input('qr-display-amount', '1')
  await click('Generate QR')
  await act(async () => container.querySelector<HTMLButtonElement>('#qr-generate-tab-supermarket')!.click())
  await input('qr-display-amount', '2')
  await click('Generate QR')
  await act(async () => finishOld('data:image/png;base64,stale'))
  expect(container.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,demo')
  expect(container.querySelector('img')?.getAttribute('alt')).toContain('Supermarket')
})

test('empty history has no receipt', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  expect(container.querySelector('.qr-wallet-screen')).toBeNull()
  expect(container.querySelector('[aria-label="Digital receipt"]')).toBeNull()
})

test('Scan QR hides tab navigation, manual entry opens payment, and Back restores Home', async () => {
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockImplementation(() => new Promise(() => {}))
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Scan QR')
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeNull()
  expect(container.querySelector('video[aria-label="Merchant QR camera preview"]')).toBeTruthy()
  expect(container.querySelector('.qr-wallet-screen')).toBeNull()
  expect(container.textContent).not.toContain('Skip scanning')
  await click('Stop camera'); await merchant()
  expect(container.querySelector('#purchase-amount')).toBeTruthy()
  expect(container.textContent).toContain('Uncle Lim Chicken Rice')
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Close scanner and return to Home"]')!.click())
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeTruthy()
  expect(commit).not.toHaveBeenCalled()
})

test('CDC Wallet opens separately from the scanner and Back returns to scanning', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="CDC Wallet"]')!.click())
  expect(container.querySelector('.qr-wallet-screen')).toBeTruthy()
  expect(container.querySelector('.qr-skip')).toBeNull()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to scanner"]')!.click())
  expect(container.querySelector('video[aria-label="Merchant QR camera preview"]')).toBeTruthy()
  expect(container.querySelector('.qr-wallet-screen')).toBeNull()
})


test('checkout separates amount and payment screens and CDC toggle shows category eligible balance', async () => {
  await renderPay(); await merchant()
  expect(container.querySelector('[role="switch"]')).toBeNull()
  await input('purchase-amount', '8.50'); await submit()
  expect(container.querySelector('#purchase-amount')).toBeNull()
  const row = container.querySelector('.qr-cdc-row')!
  expect(row.textContent).toContain('CDC vouchers')
  expect(row.textContent).toContain('100.00')
  const toggle = container.querySelector<HTMLButtonElement>('[role="switch"]')!
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  await act(async () => toggle.click())
  expect(toggle.getAttribute('aria-checked')).toBe('true')
  await click('Review purchase')
  expect(container.textContent).toContain('8.50')
  expect(commit).not.toHaveBeenCalled()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to payment"]')!.click())
  await act(async () => container.querySelector<HTMLButtonElement>('[role="switch"]')!.click())
  expect(container.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false')
  expect(commit).not.toHaveBeenCalled()
})


test('payment methods cover the remainder and partial slider movement cannot commit', async () => {
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'new', pointsEarned: 8, walletBalanceCents: 10000 } })
  await renderPay(); await merchant(); await input('purchase-amount', '8.50'); await submit()
  expect(container.textContent?.toLowerCase()).not.toContain('simulated')
  expect(container.textContent).not.toContain('Reward voucher')
  await click('Select payment methods›')
  for (const method of ['Apple Pay', 'PayNow', 'Card']) expect(container.textContent).toContain(method)
  await click('Apple Pay›'); await click('Review purchase')
  expect(container.textContent).not.toContain('Back to edit')
  const slider = container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '40')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
    slider.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }))
  })
  expect(commit).not.toHaveBeenCalled()
  await slideConfirm()
  expect(commit).toHaveBeenCalledTimes(1)
  expect(commit.mock.calls[0][0].payload.allocation).toEqual({ generalCents: 0, supermarketCents: 0, voucherCents: 0, otherCents: 850, cashCents: 0 })
})


test('local wallet provides three hundred general CDC dollars at hawker checkout', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await click('Stop camera'); await merchant(); await input('purchase-amount', '8.50'); await submit()
  expect(container.querySelector('.qr-cdc-row')?.textContent).toContain('300.00')
  expect(container.querySelector('.qr-checkout')?.textContent?.toLowerCase()).not.toContain('simulated')
  expect(commit).not.toHaveBeenCalled()
})


test('completion shows only a compact receipt and its cross returns Home', async () => {
  const { default: PaymentReceipt } = await import('../src/features/qrpayment/PaymentReceipt')
  const home = vi.fn()
  const receipt = { transactionId: 'txn-123', merchantId: 'm2', merchantName: 'Uncle Lim Chicken Rice', stallNumber: '02-12', centreId: 'Chinatown Complex', amountCents: 850, allocation: { generalCents: 500, supermarketCents: 0, voucherCents: 0, otherCents: 350, cashCents: 0 }, pointsEarned: 8, at: Date.now(), simulated: true as const, cdcAppliedCents: 500, voucherAppliedCents: 0 }
  await act(async () => root.render(createElement(PaymentReceipt, { receipt, onHome: home })))
  expect(container.textContent).toContain('Payment complete')
  expect(container.textContent).not.toContain('Transaction history')
  expect(container.textContent).not.toContain('CDC wallet')
  expect(container.textContent).not.toContain('Close receipt')
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Return to Home"]')!.click())
  expect(home).toHaveBeenCalledTimes(1)
})

test('a late camera stream cannot stop the active StrictMode camera', async () => {
  const { default: MerchantScanner } = await import('../src/features/qrpayment/MerchantScanner')
  const oldStop = vi.fn(), activeStop = vi.fn(), decoderStop = vi.fn()
  const oldStream = { getTracks: () => [{ stop: oldStop }] } as unknown as MediaStream
  const activeStream = { getTracks: () => [{ stop: activeStop }] } as unknown as MediaStream
  let resolveOld!: (stream: MediaStream) => void
  vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve })).mockResolvedValueOnce(activeStream)
  const decode = vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockImplementation(async (stream, element) => {
    Object.defineProperty(element, 'srcObject', { value: stream, writable: true, configurable: true })
    return { stop: decoderStop }
  })
  await act(async () => root.render(createElement(StrictMode, null, createElement(MerchantScanner, { fullScreen: true, onMerchant: vi.fn() }))))
  expect(decode).toHaveBeenCalledTimes(1)
  expect(container.textContent).not.toContain('Camera ready. Point it at a merchant QR.')
  expect(container.querySelector('.qr-camera-caption')?.textContent).toBe('Align the Merchant QR inside the frame to scan.')
  await act(async () => resolveOld(oldStream))
  expect(oldStop).toHaveBeenCalled()
  expect(activeStop).not.toHaveBeenCalled()
  expect(decoderStop).not.toHaveBeenCalled()
  expect(container.querySelector<HTMLVideoElement>('video')!.srcObject).toBe(activeStream)
  await act(async () => root.render(null))
  expect(activeStop).toHaveBeenCalled()
})


test('wallet shows selected category balance and settings separately from history', async () => {
  const { default: CdcWalletView } = await import('../src/features/qrpayment/CdcWalletView')
  const back = vi.fn(), refresh = vi.fn()
  const events = [{ id: 'credit', kind: 'credit' as const, generalDeltaCents: 20000, supermarketDeltaCents: 0, reason: 'link', at: Date.now() }]
  await act(async () => root.render(createElement(CdcWalletView, { wallet, events, transactions: [], loading: false, walletLoaded: true, linking: false, onBack: back, onUnlink: refresh, onLink: vi.fn(), onGenerate: vi.fn(), onReceipt: vi.fn() })))
  expect(container.textContent).not.toContain('Remaining CDC vouchers')
  expect(container.querySelectorAll('.qr-wallet-coin')).toHaveLength(18)
  expect(container.querySelector('[aria-label="CDC transaction history"]')).toBeTruthy()
  expect(container.querySelector('.qr-wallet-settings')).toBeNull()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Wallet settings"]')!.click())
  expect(container.textContent).toContain('Wallet settings')
  expect(container.querySelector('.qr-wallet-history-list')).toBeNull()
  expect(container.textContent).not.toContain(wallet.householdId)
  expect(container.textContent).not.toContain('Refresh wallet')
  expect(container.textContent).not.toContain('Generate CDC QR')
  expect(container.querySelectorAll('.qr-wallet-category-details')).toHaveLength(2)
  await click('Unlink CDC Wallet')
  expect(container.querySelector('.qr-wallet-unlink-confirm h3')?.textContent).toBe('Unlink your CDC wallet?')
  expect(container.querySelector('.qr-wallet-unlink-copy')?.textContent).toBe('CDC payments and QR generation will be unavailable until you link again. Your past CDC purchases will be kept.')
  expect(container.querySelector('.qr-wallet-unlink-cancel')?.textContent).toBe('Cancel')
  await click('Cancel')
  expect(refresh).not.toHaveBeenCalled()
  await click('Unlink CDC Wallet')
  await click('Confirm unlink')
  expect(refresh).toHaveBeenCalledTimes(1)
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to CDC wallet"]')!.click())
  expect(container.querySelector('.qr-wallet-history-list')).toBeTruthy()
})

test('wallet jar follows unexpired balance and history expands while receipt links still work', async () => {
  const { default: CdcWalletView } = await import('../src/features/qrpayment/CdcWalletView')
  const onReceipt = vi.fn()
  const events = Array.from({ length: 7 }, (_, index) => ({ id: `event-${index}`, kind: index === 6 ? 'credit' as const : 'deduction' as const, generalDeltaCents: index === 6 ? 20000 : -1000, supermarketDeltaCents: 0, reason: `purchase-${index}`, at: Date.now() - index * 86400000 }))
  const props = { wallet: { ...wallet, generalCents: 10000, supermarketExpiry: 0 }, events, transactions: [{ transactionId: 'purchase-0', merchantId: 'm1', merchantName: 'Lunch stall', stallNumber: '01', centreId: 'c1', amountCents: 1000, allocation: { generalCents: 1000, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 }, pointsEarned: 10, at: Date.now(), simulated: true as const }], loading: false, walletLoaded: true, linking: false, onBack: vi.fn(), onUnlink: vi.fn(), onLink: vi.fn(), onGenerate: vi.fn(), onReceipt }
  await act(async () => root.render(createElement(CdcWalletView, props)))
  expect(container.querySelectorAll('.qr-wallet-coin')).toHaveLength(18)
  expect(container.querySelector('.qr-wallet-remaining strong')?.textContent).toContain('100.00')
  expect(container.querySelectorAll('.qr-wallet-history-list li')).toHaveLength(5)
  expect(container.querySelector('.qr-wallet-spent')?.textContent).toContain('− SGD 10.00')
  await act(async () => container.querySelector<HTMLButtonElement>('.qr-wallet-history-list button')!.click())
  expect(onReceipt).toHaveBeenCalledWith('purchase-0')
  await click('View all')
  expect(container.querySelector('[aria-expanded="true"]')).toBeTruthy()
  expect(container.querySelectorAll('.qr-wallet-history-list li')).toHaveLength(7)
  expect(container.querySelector('.qr-wallet-credit')?.textContent).toContain('+ SGD 200.00')
  await click('View less')
  expect(container.querySelectorAll('.qr-wallet-history-list li')).toHaveLength(5)
  await act(async () => root.render(createElement(CdcWalletView, { ...props, wallet: { ...props.wallet, generalCents: 0 } })))
  expect(container.querySelectorAll('.qr-wallet-coin')).toHaveLength(0)
  expect(container.querySelector('.qr-wallet-remaining strong')?.textContent).toContain('0.00')
})

test('unlinked wallet centers the requested message and preserves loading and unavailable states', async () => {
  const { default: CdcWalletView } = await import('../src/features/qrpayment/CdcWalletView')
  const onLink = vi.fn()
  const props = { wallet: null, events: [], transactions: [], loading: false, walletLoaded: true, linking: false, onBack: vi.fn(), onUnlink: vi.fn(), onLink, onGenerate: vi.fn(), onReceipt: vi.fn() }
  await act(async () => root.render(createElement(CdcWalletView, props)))
  expect(container.querySelector('.qr-wallet-unlinked')?.textContent).toBe('You have not linked your CDC wallet. Click below to link your CDC wallet.')
  expect(container.querySelectorAll('.qr-wallet-coin')).toHaveLength(0)
  expect(container.querySelector('.qr-wallet-history-toggle')).toBeNull()
  await click('Link CDC Wallet')
  expect(onLink).toHaveBeenCalledTimes(1)
  await act(async () => root.render(createElement(CdcWalletView, { ...props, loading: true })))
  expect(container.textContent).toContain('Loading your CDC wallet')
  expect(container.querySelector('.qr-wallet-balance button')).toBeNull()
  await act(async () => root.render(createElement(CdcWalletView, { ...props, walletLoaded: false })))
  expect(container.textContent).toContain('Your CDC wallet is unavailable')
  expect(container.textContent).not.toContain('You have not linked')
})

test('wallet tabs isolate balances, expiry, jar fill and history, and support keyboard switching', async () => {
  const { default: CdcWalletView } = await import('../src/features/qrpayment/CdcWalletView')
  const events = [
    { id: 'general', kind: 'deduction' as const, generalDeltaCents: -100, supermarketDeltaCents: 0, reason: 'general-purchase', at: Date.now() },
    { id: 'mixed', kind: 'deduction' as const, generalDeltaCents: -200, supermarketDeltaCents: -500, reason: 'mixed-purchase', at: Date.now() },
    { id: 'credit', kind: 'credit' as const, generalDeltaCents: 30000, supermarketDeltaCents: 30000, reason: 'link', at: Date.now() },
  ]
  const props = { wallet: { ...wallet, generalCents: 15000, supermarketCents: 7500 }, events, transactions: [], loading: false, walletLoaded: true, linking: false, onBack: vi.fn(), onUnlink: vi.fn(), onLink: vi.fn(), onGenerate: vi.fn(), onReceipt: vi.fn() }
  await act(async () => root.render(createElement(CdcWalletView, props)))
  const general = container.querySelector<HTMLButtonElement>('#qr-wallet-tab-general')!
  const supermarket = container.querySelector<HTMLButtonElement>('#qr-wallet-tab-supermarket')!
  expect(general.getAttribute('aria-selected')).toBe('true')
  expect(container.querySelector('.qr-wallet-balance')?.textContent).toContain('150.00')
  expect(container.querySelectorAll('.qr-wallet-coin')).toHaveLength(18)
  expect(container.querySelectorAll('.qr-wallet-history-list li')).toHaveLength(3)
  await act(async () => supermarket.click())
  expect(supermarket.getAttribute('aria-selected')).toBe('true')
  expect(container.querySelector('.qr-wallet-balance')?.textContent).toContain('75.00')
  expect(container.querySelectorAll('.qr-wallet-coin')).toHaveLength(9)
  expect(container.querySelectorAll('.qr-wallet-history-list li')).toHaveLength(2)
  expect(container.querySelector('.qr-wallet-spent')?.textContent).toContain('− SGD 5.00')
  await act(async () => supermarket.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(document.activeElement).toBe(general)
  expect(general.tabIndex).toBe(0)
  expect(supermarket.tabIndex).toBe(-1)
  await act(async () => general.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })))
  expect(document.activeElement).toBe(supermarket)
  await act(async () => root.render(createElement(CdcWalletView, { ...props, wallet: { ...props.wallet, supermarketExpiry: 1 } })))
  expect(container.querySelector('.qr-wallet-balance strong')?.textContent).toContain('0.00')
  expect(container.querySelectorAll('.qr-wallet-coin')).toHaveLength(0)
  expect(container.querySelector('.qr-wallet-expiry')?.textContent).toContain('Expired')
  expect(container.querySelectorAll('.qr-wallet-history-list li')).toHaveLength(2)
  await act(async () => root.render(createElement(CdcWalletView, { ...props, events: events.filter(event => event.id === 'general') })))
  expect(container.textContent).toContain('No CDC activity yet.')
  expect(container.querySelector('.qr-wallet-history-toggle')).toBeNull()
})

test('demo linking seeds both categories and matching credits without resetting an existing wallet', async () => {
  const wallet = await readWallet('ui-user')
  expect(wallet).toMatchObject({ generalCents: 30000, supermarketCents: 30000 })
  expect((await listWalletEvents('ui-user')).find(event => event.id === 'link')).toMatchObject({ generalDeltaCents: 30000, supermarketDeltaCents: 30000 })
  expect(await linkHouseholdWallet()).toEqual({ ok: true, result: wallet })
})

test('payment refreshes the wallet and rejects changed balances before making a new purchase', async () => {
  await renderPay(); await merchant(); await input('purchase-amount', '10'); await submit()
  expect(refreshWallet).toHaveBeenCalledTimes(1)
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Use CDC vouchers"]')!.click())
  await click('Review purchase')
  expect(refreshWallet).toHaveBeenCalledTimes(2)
  refreshWallet.mockResolvedValue(null)
  await slideConfirm()
  expect(refreshWallet).toHaveBeenCalledTimes(3)
  expect(commit).not.toHaveBeenCalled()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('Your CDC balance changed')
  await click('OK')
  expect(container.querySelector('[aria-label="Use CDC vouchers"]')?.getAttribute('aria-checked')).toBe('false')
})

test('a failed fresh wallet check blocks checkout and supports retry', async () => {
  refreshWallet.mockRejectedValueOnce(new Error('offline'))
  await renderPay(); await merchant(); await input('purchase-amount', '10'); await submit()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('could not be checked')
  expect(commit).not.toHaveBeenCalled()
  await click('OK'); await submit()
  expect(container.querySelector('.qr-payment-step')).toBeTruthy()
})

test('unlinked wallets cannot generate QR and demo relinking preserves saved amounts', async () => {
  const { stubStore, createStubOperations } = await import('../src/contract/stubs/stubs')
  const record = stubStore.get('ui-user')!
  const original = structuredClone(record)
  try {
    record.walletGeneralCents = 1234
    record.walletSupermarketCents = 5678
    expect((await unlinkHouseholdWallet()).ok).toBe(true)
    expect(await readWallet('ui-user')).toBeNull()
    const ops = createStubOperations({ auth: { currentUser: { uid: 'ui-user' } }, store: stubStore })
    expect(await ops.commitSimulatedPurchase({ requestId: 'unlinked-test', payload: { merchantId: 'm2', amountCents: 100, allocation: { generalCents: 100, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 } } })).toEqual({ ok: false, error: { kind: 'conflict' } })
    await act(async () => root.render(createElement(GenerateCdcQr, { wallet: null, onBack: vi.fn() })))
    expect(container.querySelector<HTMLInputElement>('#qr-display-amount')!.disabled).toBe(true)
    expect(generate).not.toHaveBeenCalled()
    expect((await linkHouseholdWallet()).ok).toBe(true)
    expect(await readWallet('ui-user')).toMatchObject({ generalCents: 1234, supermarketCents: 5678 })
  } finally { stubStore.set('ui-user', original); await linkHouseholdWallet() }
})

test.each([undefined, false, [false], [true]])('torch stays disabled when the camera cannot toggle it, capability %j', async capability => {
  const { default: MerchantScanner } = await import('../src/features/qrpayment/MerchantScanner')
  const track = { getCapabilities: () => ({ torch: capability }), stop: vi.fn(), applyConstraints: vi.fn() }
  vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream)
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockResolvedValue({ stop: vi.fn() })
  await act(async () => root.render(createElement(MerchantScanner, { fullScreen: true, onMerchant: vi.fn() })))
  const button = container.querySelector<HTMLButtonElement>('.qr-torch')!
  expect(button.disabled).toBe(true)
  await act(async () => button.click())
  expect(track.applyConstraints).not.toHaveBeenCalled()
  expect(container.querySelector('video')).toBeTruthy()
})

test.each([true, [false, true]])('torch toggles the current camera and releases it when scanning stops, capability %j', async capability => {
  const { default: MerchantScanner } = await import('../src/features/qrpayment/MerchantScanner')
  const track = { getCapabilities: () => ({ torch: capability }), stop: vi.fn(), applyConstraints: vi.fn().mockResolvedValue(undefined) }
  vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream)
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockResolvedValue({ stop: vi.fn() })
  await act(async () => root.render(createElement(MerchantScanner, { fullScreen: true, onMerchant: vi.fn() })))
  const button = container.querySelector<HTMLButtonElement>('.qr-torch')!
  expect(button.disabled).toBe(false)
  await act(async () => button.click())
  expect(track.applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: true }] })
  expect(button.getAttribute('aria-pressed')).toBe('true')
  await act(async () => button.click())
  expect(track.applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: false }] })
  expect(button.getAttribute('aria-pressed')).toBe('false')
  await act(async () => button.click())
  await click('Stop camera')
  expect(track.stop).toHaveBeenCalled()
  expect(button.disabled).toBe(true)
  expect(button.getAttribute('aria-pressed')).toBe('false')
})

test('a torch hardware error disables torch without stopping scanning', async () => {
  const { default: MerchantScanner } = await import('../src/features/qrpayment/MerchantScanner')
  const track = { getCapabilities: () => ({ torch: true }), stop: vi.fn(), applyConstraints: vi.fn().mockRejectedValue(new Error('NotSupportedError')) }
  vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream)
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockResolvedValue({ stop: vi.fn() })
  await act(async () => root.render(createElement(MerchantScanner, { fullScreen: true, onMerchant: vi.fn() })))
  await act(async () => container.querySelector<HTMLButtonElement>('.qr-torch')!.click())
  expect(container.querySelector<HTMLButtonElement>('.qr-torch')!.disabled).toBe(true)
  expect(container.textContent).toContain('You can continue scanning without it.')
  expect(track.stop).not.toHaveBeenCalled()
  expect(container.querySelector('video')).toBeTruthy()
})


test('live redemption hides the used code and shows one celebration with confetti', async () => {
  const paid = vi.fn()
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn(), onPaid: paid })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  const notify = watchQr.mock.calls.at(-1)![1]
  await act(async () => notify({ token: 'a'.repeat(64), category: 'general', amountCents: 500, status: 'redeemed', transactionId: 'cdc-txn', expiresAt: Date.now() + 60000 }))
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('.qr-payment-cheer')?.textContent).toContain('Payment successful')
  expect(container.querySelectorAll('.qr-link-confetti i')).toHaveLength(16)
  expect(paid).toHaveBeenCalledTimes(1)
})

test('merchant mode is restricted by access check, scans customer payloads and confirms before redeeming', async () => {
  merchantAccess.mockResolvedValue(true)
  inspectQr.mockResolvedValue({ category: 'general', amountCents: 500, merchantName: 'Uncle Lim Chicken Rice' })
  redeemQr.mockRejectedValueOnce(new Error('Connection failed. Retry to check.')).mockResolvedValueOnce({ transactionId: 'cdc-txn' })
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Switch to merchant mode')
  expect(container.querySelector('h1')?.textContent).toBe('Merchant mode')
  await input('merchant-id', 'HEW-CDC-DISPLAY:general:500'); await submit()
  expect(inspectQr).not.toHaveBeenCalled()
  await click('OK')
  await input('merchant-id', `HEW-CDC-PAY:v1:${'a'.repeat(64)}`); await submit()
  expect(inspectQr).toHaveBeenCalledWith('a'.repeat(64))
  expect(redeemQr).not.toHaveBeenCalled()
  await click('Confirm redemption')
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Connection failed')
  await click('Confirm redemption')
  expect(redeemQr.mock.calls[0]).toEqual(redeemQr.mock.calls[1])
  expect(container.textContent).toContain('Payment received!')
  await click('Scan next customer')
  expect(container.querySelector('#merchant-id')).toBeTruthy()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Return to user mode"]')!.click())
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeTruthy()
})

test('ordinary users cannot see the merchant switch', async () => {
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  expect(container.textContent).not.toContain('Switch to merchant mode')
})

test('authorization failures preserve the amount and live update failure hides the code', async () => {
  createQr.mockRejectedValueOnce(new Error('Your CDC balance is unavailable.'))
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn() })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('balance is unavailable')
  expect(container.querySelector<HTMLInputElement>('#qr-display-amount')?.value).toBe('5')
  expect(container.querySelector('img')).toBeNull()
  await click('Generate QR')
  expect(container.querySelector('img')).toBeTruthy()
  await act(async () => watchQr.mock.calls.at(-1)![2]())
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('disconnected')
  await input('qr-display-amount', '6')
  expect(cancelQr).toHaveBeenCalledWith('a'.repeat(64))
})

test('camera CDC decoding stops duplicate callbacks and releases the camera before showing confirmation', async () => {
  const { default: MerchantScanner } = await import('../src/features/qrpayment/MerchantScanner')
  const accepted = vi.fn(), stop = vi.fn(), decoderStop = vi.fn()
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream
  vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue(stream)
  let decoded: Parameters<BrowserQRCodeReader['decodeFromStream']>[2]
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockImplementation(async (_stream, _element, callback) => {
    decoded = callback
    return { stop: decoderStop }
  })
  await act(async () => root.render(createElement(MerchantScanner, { onCdcQr: accepted })))
  await click('Start camera')
  const result = { getText: () => `HEW-CDC-PAY:v1:${'a'.repeat(64)}` } as Parameters<typeof decoded>[0]
  await act(async () => {
    decoded!(result, undefined, { stop: decoderStop })
    decoded!(result, undefined, { stop: decoderStop })
  })
  expect(accepted).toHaveBeenCalledTimes(1)
  expect(accepted).toHaveBeenCalledWith('a'.repeat(64))
  expect(stop).toHaveBeenCalled()
  expect(container.querySelector('video')).toBeNull()
})


test('changing the amount replaces the code and ignores late notifications from the previous subscription', async () => {
  let sequence = 0
  createQr.mockImplementation(async (amountCents, category) => ({ token: String(++sequence).repeat(64), category, amountCents, status: 'pending', expiresAt: Date.now() + 60000 }))
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn() })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  const oldUpdate = watchQr.mock.calls.at(-1)![1]
  const oldError = watchQr.mock.calls.at(-1)![2]
  await input('qr-display-amount', '10'); await click('Generate QR')
  await act(async () => {
    oldUpdate({ token: '2'.repeat(64), status: 'pending' })
    oldError()
  })
  expect(container.querySelector('img')).toBeTruthy()
  expect(container.querySelector('.qr-generate-code strong')?.textContent).toContain('10.00')
  expect(container.querySelector('[role="alert"]')).toBeNull()
  expect(generate).toHaveBeenLastCalledWith(`HEW-CDC-PAY:v1:${'2'.repeat(64)}`)
})

test('a code hides after one minute and regeneration resets expiry for the full new minute', async () => {
  vi.useFakeTimers()
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn() })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  await act(async () => { await vi.advanceTimersByTimeAsync(45000) })
  expect(container.querySelector('img')).toBeTruthy()
  await click('Regenerate QR')
  expect(createQr).toHaveBeenCalledTimes(2)
  await act(async () => { await vi.advanceTimersByTimeAsync(15000) })
  expect(container.querySelector('img')).toBeTruthy()
  await act(async () => { await vi.advanceTimersByTimeAsync(44999) })
  expect(container.querySelector('img')).toBeTruthy()
  await act(async () => { await vi.advanceTimersByTimeAsync(1) })
  expect(container.querySelector('img')).toBeNull()
  expect(container.textContent).toContain('This QR code has expired.')
  expect(container.querySelector('[role="alert"]')).toBeNull()
  await click('Generate QR')
  expect(container.querySelector('img')).toBeTruthy()
  expect(commit).not.toHaveBeenCalled()
})
