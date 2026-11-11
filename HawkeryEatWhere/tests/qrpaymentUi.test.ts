// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BrowserQRCodeReader } from '@zxing/browser'
import PaymentProgress from '../src/features/qrpayment/PaymentProgress'
import ScanAndPay from '../src/features/qrpayment/ScanAndPay'
import GenerateCdcQr from '../src/features/qrpayment/GenerateCdcQr'
import QRPaymentScreen from '../src/features/qrpayment/QRPaymentScreen'
import { linkHouseholdWallet, unlinkHouseholdWallet, listWalletEvents, readWallet } from '../src/features/qrpayment/cdcWalletService'
import { readPendingPurchase } from '../src/features/qrpayment/pendingPurchase'

const { commit, generate, refreshWallet, createQr, cancelQr, watchQr, inspectQr, redeemQr, merchantAccess } = vi.hoisted(() => ({ commit: vi.fn(), generate: vi.fn(), refreshWallet: vi.fn(), createQr: vi.fn(), cancelQr: vi.fn(), watchQr: vi.fn(), inspectQr: vi.fn(), redeemQr: vi.fn(), merchantAccess: vi.fn() }))
const membershipMocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('../src/features/rewards/membershipService', () => ({ loadMembershipTier: membershipMocks.load }))
const voucherMocks = vi.hoisted(() => ({ load: vi.fn(), create: vi.fn(), cancel: vi.fn(), watch: vi.fn(), inspect: vi.fn(), redeem: vi.fn() }))
vi.mock('../src/features/rewards/voucherPaymentService', () => ({ loadGeneralVouchers: voucherMocks.load, createVoucherQr: voucherMocks.create, cancelVoucherQr: voucherMocks.cancel, watchVoucherQr: voucherMocks.watch, inspectVoucherQr: voucherMocks.inspect, redeemVoucherQr: voucherMocks.redeem }))
vi.mock('../src/contract/callable', () => ({ callableOperations: { commitSimulatedPurchase: commit } }))
const preferenceMocks = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }))
vi.mock('../src/features/qrpayment/paymentPreferencesService', () => ({ readDefaultPaymentMethod: preferenceMocks.read, saveDefaultPaymentMethod: preferenceMocks.save }))
vi.mock('../src/features/qrpayment/cdcQrService', () => ({ createCdcQr: createQr, cancelCdcQr: cancelQr, watchCdcQr: watchQr, inspectCdcQr: inspectQr, redeemCdcQr: redeemQr, hasMerchantAccess: merchantAccess }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'ui-user' } }, firebaseApp: null }))
vi.mock('../src/features/home/HomeDashboard', () => ({ default: () => createElement('h1', null, 'Home') }))
vi.mock('../src/contract/provider', () => ({ getOperations: () => ({ commitSimulatedPurchase: commit }) }))
vi.mock('lottie-web/build/player/lottie_light', () => ({ default: { loadAnimation: vi.fn(() => ({ addEventListener: vi.fn(), destroy: vi.fn(), goToAndStop: vi.fn(), goToAndPlay: vi.fn() })) } }))
vi.mock('qrcode', () => ({ default: { toDataURL: generate } }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLElement
let root: Root
beforeEach(async () => {
  vi.stubGlobal('navigator', Object.create(navigator, {
    userAgent: { value: navigator.userAgent },
    platform: { value: navigator.platform },
    mediaDevices: { value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [] }) } },
  }))
  membershipMocks.load.mockReset().mockResolvedValue({ name: 'Member', min: 0, voucherCents: 0, cashbackPercent: 0 })
  voucherMocks.load.mockReset().mockResolvedValue([])
  voucherMocks.create.mockReset(); voucherMocks.cancel.mockReset().mockResolvedValue(null); voucherMocks.watch.mockReset().mockReturnValue(vi.fn()); voucherMocks.inspect.mockReset(); voucherMocks.redeem.mockReset()
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockResolvedValue({ stop: vi.fn() })
  preferenceMocks.read.mockReset().mockResolvedValue(null); preferenceMocks.save.mockReset().mockResolvedValue(undefined)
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
  const button = [...container.querySelectorAll('button')].find(b => (b.textContent === text || b.getAttribute('aria-label') === text) && (!b.closest('dialog') || b.closest('dialog')!.open))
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
  if (container.querySelector<HTMLFormElement>('.qr-manual-form')?.hidden) {
    const callback = vi.mocked(BrowserQRCodeReader.prototype.decodeFromStream).mock.calls.at(-1)![2]
    await act(async () => callback!({ getText: () => `HEW-MERCHANT:${id}` } as never, undefined, { stop: vi.fn() }))
  } else { await input('merchant-id', id); await submit() }
}

async function slideConfirm() {
  const slider = container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '100')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
    slider.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }))
  })
}

test('manual fallback rejects unknown QR and opens a single checkout with merchant details', async () => {
  await renderPay()
  await input('merchant-id', 'unknown'); await submit()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('not recognised')
  await click('OK')
  await merchant('m1')
  expect(container.querySelector('#purchase-amount')).toBeTruthy()
  expect(container.querySelector('[role="switch"]')).toBeTruthy()
  expect(container.querySelector('.qr-confirm-slider')).toBeTruthy()
  expect(container.textContent).not.toContain('Demo only. No real money moves.')
  await click('Back to scanner')
  expect(container.querySelector('#merchant-id')).toBeTruthy()
  expect(commit).not.toHaveBeenCalled()
})
test('checkout actively validates amounts and disables confirmation without a public limit', async () => {
  await renderPay(); await merchant()
  expect(container.querySelector('#purchase-limit')).toBeNull()
  expect(container.textContent).not.toContain('Transaction limit')
  for (const [value, message] of [['', 'Enter an order amount'], ['0', 'greater than zero'], ['-1', 'greater than zero'], ['1.001', 'two decimal'], ['1000.01', 'too high'], ['abc', 'greater than zero']]) {
    await input('purchase-amount', value)
    const slider = container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!
    expect(slider.disabled).toBe(true)
    expect(container.querySelector('#checkout-validation')?.textContent).toContain(message)
    await slideConfirm()
    expect(commit).not.toHaveBeenCalled()
    expect(container.querySelector('dialog[open]')).toBeNull()
  }
  await input('purchase-amount', '10')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(true)
  await click('Select payment method'); await click('Debit / Credit Card')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(false)
  expect(container.querySelector('.qr-checkout-points')?.textContent).toContain('+15 Hawker Points')
  expect(container.querySelector<HTMLInputElement>('#purchase-amount')!.value).toBe('10')
})
test.each([false, true])('failure keeps the same request after remount when wallet refresh is unavailable, offline %j', async offline => {
  commit.mockResolvedValueOnce({ ok: false, error: { kind: 'internal' } }).mockResolvedValueOnce({ ok: true, result: { transactionId: 'txn', pointsEarned: 10, walletBalanceCents: 20000 } })
  await renderPay(); await merchant(); await input('purchase-amount', '10'); await click('Select payment method'); await click('Debit / Credit Card')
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
  await click('General CDC'); await click('Generate CDC QR')
  expect(container.querySelector('h1')?.textContent).toBe('CDC QR')
  expect(container.querySelectorAll('h1')).toHaveLength(1)
  expect(container.querySelector('.qr-pay')).toBeNull()
  expect(container.querySelector('video')).toBeNull()
  for (const text of ['Scan and pay', 'Generate CDC QR', 'Refresh payment records', 'Demo only. No real money moves.', 'Display only.']) expect(container.textContent).not.toContain(text)
  expect(container.querySelector('label')?.textContent).toBe('CDC Amount to Redeem: (SGD)')
  const back = container.querySelector<HTMLButtonElement>('[aria-label="Back to Wallet"]')!
  expect(back.querySelector('path')?.getAttribute('d')).toBe('m15 5-7 7 7 7')
  await act(async () => back.click())
  expect(container.querySelector('h1')?.textContent).toBe('Wallet')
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

test('Scan QR starts the camera, decoded QR opens payment, and Back restores Home', async () => {
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockImplementation(() => new Promise(() => {}))
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Scan QR')
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeNull()
  expect(container.querySelector('video[aria-label="Merchant QR camera preview"]')).toBeTruthy()
  expect(container.querySelector('.qr-wallet-screen')).toBeNull()
  expect(container.textContent).not.toContain('Skip scanning')
  await merchant()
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


test('checkout allows an exact partial CDC amount and assigns the remainder to the selected method', async () => {
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'new' } })
  await renderPay(); await merchant(); await input('purchase-amount', '8.50')
  expect(container.querySelector('.qr-cdc-row')?.textContent).toContain('100.00')
  await click('Use CDC vouchers')
  await input('cdc-amount', '3.25')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('5.25')
  await click('Select payment method'); await click('Google Pay')
  await slideConfirm()
  expect(commit.mock.calls[0][0].payload.allocation).toEqual({ generalCents: 325, supermarketCents: 0, voucherCents: 0, otherCents: 525, cashCents: 0 })
})

test('payment sheet has icons, closes on selection, backdrop, Escape and close, and partial slides cannot commit', async () => {
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'new' } })
  await renderPay(); await merchant(); await input('purchase-amount', '8.50')
  await click('Select payment method')
  const sheet = container.querySelector<HTMLDialogElement>('[aria-labelledby="payment-method-title"]')!
  expect(sheet.open).toBe(true)
  expect(sheet.querySelectorAll('.qr-payment-icon')).toHaveLength(4)
  await click('Close payment methods')
  expect(sheet.open).toBe(false)
  await click('Select payment method')
  await act(async () => sheet.click())
  expect(sheet.open).toBe(false)
  await click('Select payment method')
  await act(async () => sheet.dispatchEvent(new Event('cancel', { bubbles: true })))
  expect(sheet.open).toBe(false)
  await click('Select payment method'); await click('Apple Pay')
  expect(sheet.open).toBe(false)
  const slider = container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '40')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
    slider.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }))
  })
  expect(commit).not.toHaveBeenCalled()
  await slideConfirm()
  expect(commit).toHaveBeenCalledTimes(1)
  expect(commit.mock.calls[0][0].payload.allocation.otherCents).toBe(850)
})

test('local wallet provides three hundred general CDC dollars at hawker checkout', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await merchant(); await input('purchase-amount', '8.50')
  expect(container.querySelector('.qr-cdc-row')?.textContent).toContain('300.00')
  expect(commit).not.toHaveBeenCalled()
})

test('paper receipt keeps purchase details and its cross returns Home', async () => {
  const { default: PaymentReceipt } = await import('../src/features/qrpayment/PaymentReceipt')
  const home = vi.fn()
  const receipt = { transactionId: 'txn-123', merchantId: 'm2', merchantName: 'Uncle Lim Chicken Rice', stallNumber: '02-12', centreId: 'Chinatown Complex', amountCents: 850, allocation: { generalCents: 500, supermarketCents: 0, voucherCents: 0, otherCents: 350, cashCents: 0 }, pointsEarned: 8, pointsBalanceBefore: 100, pointsBalanceAfter: 108, at: Date.parse('2026-10-25T15:03:05.000Z'), simulated: true as const, cdcAppliedCents: 500, voucherAppliedCents: 0 }
  await act(async () => root.render(createElement(PaymentReceipt, { receipt, onHome: home })))
  expect(container.textContent).toContain('Payment complete')
  expect(container.querySelector('.qr-receipt-id')?.textContent).toBe('Receipt No.:txn-123')
  expect(container.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-25T15:03:05.000Z')
  expect(container.querySelector('time')?.textContent).toContain('23:03:05 SGT')
  expect(container.querySelector('.qr-receipt-total')?.textContent).toBe('Total paidSGD 8.50')
  expect([...container.querySelectorAll('dt')].map(element => element.textContent)).toEqual(['CDC vouchers', 'Other payment'])
  expect(container.querySelector('.qr-receipt-simulation')?.textContent).toBe('Simulated payment')
  expect(container.querySelector('.qr-receipt-points')?.textContent).toBe('Hawker Points earned+8')
  expect(container.textContent).toContain('Total Hawker Points100 + 8 = 108')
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
  expect(container.querySelector('.qr-camera-caption')?.textContent).toContain('Keep the whole QR and its white border visible.')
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
  await click('General CDC')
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
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to Wallet"]')!.click())
  expect(container.querySelector('.qr-wallet-history-list')).toBeTruthy()
})

test('wallet jar follows unexpired balance and history expands while receipt links still work', async () => {
  const { default: CdcWalletView } = await import('../src/features/qrpayment/CdcWalletView')
  const onReceipt = vi.fn()
  const events = Array.from({ length: 7 }, (_, index) => ({ id: `event-${index}`, kind: index === 6 ? 'credit' as const : 'deduction' as const, generalDeltaCents: index === 6 ? 20000 : -1000, supermarketDeltaCents: 0, reason: `purchase-${index}`, at: Date.now() - index * 86400000 }))
  const props = { wallet: { ...wallet, generalCents: 10000, supermarketExpiry: 0 }, events, transactions: [{ transactionId: 'purchase-0', merchantId: 'm1', merchantName: 'Lunch stall', stallNumber: '01', centreId: 'c1', amountCents: 1000, allocation: { generalCents: 1000, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 }, pointsEarned: 10, at: Date.now(), simulated: true as const }], loading: false, walletLoaded: true, linking: false, onBack: vi.fn(), onUnlink: vi.fn(), onLink: vi.fn(), onGenerate: vi.fn(), onReceipt }
  await act(async () => root.render(createElement(CdcWalletView, props)))
  await click('General CDC')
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
  await click('General CDC')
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
  await click('General CDC')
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
  expect(document.activeElement?.id).toBe('qr-wallet-tab-overview')
  await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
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
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Use CDC vouchers')
  refreshWallet.mockResolvedValue(null)
  await slideConfirm()
  expect(refreshWallet).toHaveBeenCalledTimes(1)
  expect(commit).not.toHaveBeenCalled()
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('Your CDC balance changed')
  await click('Back to checkout')
  expect(container.querySelector('[aria-label="Use CDC vouchers"]')?.getAttribute('aria-checked')).toBe('false')
})

test('a failed fresh wallet check blocks checkout and supports retry', async () => {
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'new' } })
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('Debit / Credit Card')
  refreshWallet.mockRejectedValueOnce(new Error('offline'))
  await slideConfirm()
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('could not be checked')
  expect(commit).not.toHaveBeenCalled()
  await click('Back to checkout'); await slideConfirm()
  expect(commit).toHaveBeenCalledTimes(1)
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
  await act(async () => root.render(null))
  expect(track.stop).toHaveBeenCalled()
  expect(container.querySelector('video')).toBeNull()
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


test('confirmed CDC redemption hides the code and shows the shared success animation once', async () => {
  const paid = vi.fn()
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn(), onPaid: paid })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  const notify = watchQr.mock.calls.at(-1)![1]
  await act(async () => notify({ token: 'a'.repeat(64), category: 'general', amountCents: 500, status: 'redeemed', transactionId: 'cdc-txn', expiresAt: Date.now() + 60000 }))
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('Payment successful')
  expect(container.querySelector('.qr-payment-animation')).toBeTruthy()
  await act(async () => notify({ token: 'a'.repeat(64), status: 'redeemed', transactionId: 'cdc-txn' }))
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
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('balance is unavailable')
  await click('Back to QR')
  expect(container.querySelector<HTMLInputElement>('#qr-display-amount')?.value).toBe('5')
  expect(container.querySelector('img')).toBeNull()
  await click('Generate QR')
  expect(container.querySelector('img')).toBeTruthy()
  await act(async () => watchQr.mock.calls.at(-1)![2]())
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('disconnected')
  expect(container.querySelector('.qr-payment-progress h2')?.textContent).toBe('Payment status unavailable')
  await click('Back to QR')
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
  await click('Back to QR')
  await click('Generate QR')
  expect(container.querySelector('img')).toBeTruthy()
  expect(commit).not.toHaveBeenCalled()
})


test.each(['-1', '1.001', '101', '11'])('invalid CDC allocation %s never commits', async value => {
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Use CDC vouchers'); await input('cdc-amount', value)
  await slideConfirm()
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(true)
  expect(commit).not.toHaveBeenCalled()
})

test('supermarket checkout uses both eligible categories and CDC alone needs no other method', async () => {
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'new' } })
  await renderPay(); await merchant('m1'); await input('purchase-amount', '150')
  await click('Use CDC vouchers'); await slideConfirm()
  expect(commit.mock.calls[0][0].payload.allocation).toEqual({ generalCents: 10000, supermarketCents: 5000, voucherCents: 0, otherCents: 0, cashCents: 0 })
})

test('PayNow generates a nonbank QR, requires demo payment and expires at five minutes', async () => {
  vi.useFakeTimers()
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('PayNow')
  expect(generate.mock.calls[0][0]).toMatch(/^HEW-SIMULATED-PAYNOW:v1:/)
  expect(container.querySelector('.qr-paynow img')).toBeTruthy()
  await slideConfirm()
  expect(commit).not.toHaveBeenCalled()
  await click('Simulate PayNow payment')
  await act(async () => vi.advanceTimersByTime(300000))
  expect(container.querySelector('.qr-paynow img')).toBeNull()
  expect(container.querySelector('.qr-paynow')?.textContent).toContain('QR expired')
  await slideConfirm()
  expect(commit).not.toHaveBeenCalled()
  await click('Generate new PayNow QR')
  expect(generate).toHaveBeenCalledTimes(2)
  await click('Simulate PayNow payment')
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'paynow' } })
  await slideConfirm()
  expect(commit).toHaveBeenCalledTimes(1)
})

test('editing order invalidates PayNow authorization and ignores a stale QR result', async () => {
  let finishOld: (image: string) => void = () => {}
  generate.mockImplementationOnce(() => new Promise<string>(resolve => { finishOld = resolve }))
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('PayNow')
  await input('purchase-amount', '12')
  await act(async () => finishOld('data:image/png;base64,stale'))
  expect(container.querySelector('.qr-paynow img')?.getAttribute('src')).toBe('data:image/png;base64,demo')
  await click('Simulate PayNow payment')
  await input('purchase-amount', '14')
  await slideConfirm()
  expect(commit).not.toHaveBeenCalled()
  expect(container.querySelector('#checkout-validation')?.textContent).toContain('Complete the simulated PayNow payment')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(true)
})

test('PayNow generation failure offers retry without committing', async () => {
  generate.mockRejectedValueOnce(new Error('QR failed'))
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('PayNow')
  expect(container.querySelector('.qr-paynow [role="alert"]')?.textContent).toContain('could not be generated')
  await click('Generate new PayNow QR')
  expect(container.querySelector('.qr-paynow img')).toBeTruthy()
  expect(commit).not.toHaveBeenCalled()
})


test('reselecting PayNow retains authorization, while editing back to the same amount requires a new demo payment', async () => {
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('PayNow'); await click('Simulate PayNow payment')
  await click('Select payment method'); await click('PayNow')
  expect(container.querySelector('.qr-paynow')?.textContent).toContain('Demo payment received')
  await input('purchase-amount', '10.00')
  expect(container.querySelector('.qr-paynow img')).toBeTruthy()
  await input('purchase-amount', '10')
  await slideConfirm()
  expect(commit).not.toHaveBeenCalled()
  expect(container.querySelector('#checkout-validation')?.textContent).toContain('Complete the simulated PayNow payment')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(true)
})

test('PayNow expiry during wallet refresh blocks a fresh commit', async () => {
  vi.useFakeTimers()
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('PayNow'); await click('Simulate PayNow payment')
  refreshWallet.mockImplementationOnce(async () => { await vi.advanceTimersByTimeAsync(300000); return wallet })
  await slideConfirm()
  expect(commit).not.toHaveBeenCalled()
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('PayNow QR expired')
})

test('CDC cannot use supermarket balance at a hawker or expired general balance', async () => {
  await renderPay(); await merchant(); await input('purchase-amount', '150')
  await click('Use CDC vouchers'); await input('cdc-amount', '150')
  await slideConfirm()
  expect(commit).not.toHaveBeenCalled()
  expect(container.querySelector('#checkout-validation')?.textContent).toContain('available SGD 100.00')
  await input('cdc-amount', '1')
  await click('Select payment method'); await click('Debit / Credit Card')
  refreshWallet.mockResolvedValueOnce({ ...wallet, generalExpiry: 1 })
  await slideConfirm()
  expect(commit).not.toHaveBeenCalled()
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('Maximum available SGD 0.00')
})

test('CDC input appears below the switch only when enabled', async () => {
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  expect(container.querySelector('#cdc-amount')).toBeNull()
  await click('Use CDC vouchers')
  const field = container.querySelector<HTMLInputElement>('#cdc-amount')!
  expect(field.value).toBe('10.00')
  expect(field.closest('.qr-cdc-row')).toBeNull()
  await input('cdc-amount', '2.50')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('7.50')
  await click('Use CDC vouchers')
  expect(container.querySelector('#cdc-amount')).toBeNull()
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('10.00')
})

test('loading, failure and success use the supplied animations and preserve a single retry request', async () => {
  const lottie = (await import('lottie-web/build/player/lottie_light')).default
  let finish: (value: unknown) => void = () => {}
  const onCommitted = vi.fn().mockResolvedValue(undefined)
  commit.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await act(async () => root.render(createElement(ScanAndPay, { wallet, refreshWallet, enabled: true, onCommitted })))
  await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('Debit / Credit Card'); await slideConfirm()
  expect(container.querySelector('.qr-checkout')).toBeNull()
  expect(container.querySelector('h2')?.textContent).toBe('Processing payment')
  expect(vi.mocked(lottie.loadAnimation).mock.lastCall?.[0]).toMatchObject({ path: expect.stringContaining('MoneyTransferAnimation'), loop: true })
  const firstPlayer = vi.mocked(lottie.loadAnimation).mock.results.at(-1)!.value
  const firstRequest = commit.mock.calls[0][0]
  await act(async () => finish({ ok: false, error: { kind: 'internal' } }))
  expect(container.querySelector('h2')?.textContent).toBe('Payment not completed')
  expect(firstPlayer.destroy).toHaveBeenCalledTimes(1)
  expect(vi.mocked(lottie.loadAnimation).mock.lastCall?.[0]).toMatchObject({ path: expect.stringContaining('PaymentFailedAnimation'), loop: false })
  await click('Back to checkout')
  expect(container.querySelector<HTMLFieldSetElement>('.qr-checkout-fields')!.disabled).toBe(true)
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(false)
  commit.mockResolvedValueOnce({ ok: true, result: { transactionId: 'complete' } })
  await slideConfirm()
  expect(commit.mock.calls[1][0]).toEqual(firstRequest)
  expect(container.querySelector('h2')?.textContent).toBe('Payment successful')
  await vi.waitFor(() => expect(vi.mocked(lottie.loadAnimation).mock.lastCall?.[0]).toMatchObject({ path: expect.stringContaining('PaySuccessAnimation'), loop: false }))
  expect(readPendingPurchase('ui-user')).toBeNull()
  expect(onCommitted).not.toHaveBeenCalled()
  await click('View receipt')
  expect(onCommitted).toHaveBeenCalledExactlyOnceWith('complete')
  expect(commit).toHaveBeenCalledTimes(2)
})

test('payment animation honors reduced motion and cleans up its player', async () => {
  const lottie = (await import('lottie-web/build/player/lottie_light')).default
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList)
  await act(async () => root.render(createElement(PaymentProgress, { state: 'success', busy: false, message: 'Done', onReceipt: vi.fn(), onBack: vi.fn() })))
  expect(vi.mocked(lottie.loadAnimation).mock.lastCall?.[0].autoplay).toBe(false)
  const player = vi.mocked(lottie.loadAnimation).mock.results.at(-1)!.value
  expect(document.activeElement).toBe(container.querySelector('h2'))
  await act(async () => root.render(null))
  expect(player.destroy).toHaveBeenCalledTimes(1)
})


test('receipt shows only used payment sources and preserves the full receipt number', async () => {
  const { default: PaymentReceipt } = await import('../src/features/qrpayment/PaymentReceipt')
  const receipt = { transactionId: 'receipt-number-that-must-remain-complete-1234567890', merchantId: 'm2', merchantName: 'Uncle Lim Chicken Rice', stallNumber: '02-12', centreId: 'Chinatown Complex', amountCents: 1000, allocation: { generalCents: 0, supermarketCents: 0, otherCents: 0, voucherCents: 100, cashCents: 900 }, pointsEarned: 15, at: Date.now(), simulated: true as const, cdcAppliedCents: 0, voucherAppliedCents: 100 }
  await act(async () => root.render(createElement(PaymentReceipt, { receipt, onHome: vi.fn() })))
  expect([...container.querySelectorAll('dt')].map(element => element.textContent)).toEqual(['Cash', 'Voucher'])
  expect([...container.querySelectorAll('dd')].map(element => element.textContent)).toEqual(['SGD 9.00', 'SGD 1.00'])
  expect(container.querySelector('.qr-receipt-id')?.textContent).toBe(`Receipt No.:${receipt.transactionId}`)
})

test('Wallet opens General by default with all merchant purchases even without a CDC wallet', async () => {
  const { default: CdcWalletView } = await import('../src/features/qrpayment/CdcWalletView')
  const onReceipt = vi.fn()
  const transactions = Array.from({ length: 7 }, (_, index) => ({ transactionId: `merchant-${index}`, merchantId: 'm2', merchantName: `Merchant ${index}`, stallNumber: '02-12', centreId: 'Chinatown Complex', amountCents: 1000, allocation: { generalCents: index % 2 ? 100 : 0, supermarketCents: 0, voucherCents: 0, cashCents: 0, otherCents: index % 2 ? 900 : 1000 }, pointsEarned: 15, at: Date.now(), simulated: true as const }))
  await act(async () => root.render(createElement(CdcWalletView, { wallet: null, events: [], transactions, loading: false, walletLoaded: true, linking: false, onBack: vi.fn(), onUnlink: vi.fn(), onLink: vi.fn(), onGenerate: vi.fn(), onReceipt, onSavePaymentMethod: vi.fn() })))
  expect(container.querySelector('h1')?.textContent).toBe('Wallet')
  expect(container.querySelectorAll('[role="tab"]')).toHaveLength(3)
  expect(container.querySelector('#qr-wallet-tab-overview')?.getAttribute('aria-selected')).toBe('true')
  expect(container.querySelector('.qr-wallet-card-art')).toBeTruthy()
  expect(container.textContent).toContain('No default set')
  expect(container.querySelectorAll('.qr-wallet-history-list li')).toHaveLength(7)
  await act(async () => container.querySelector<HTMLButtonElement>('.qr-wallet-history-list button')!.click())
  expect(onReceipt).toHaveBeenCalledExactlyOnceWith('merchant-0')
})

test('direct Wallet entry avoids the camera and returns to Home', async () => {
  const onBack = vi.fn()
  await act(async () => root.render(createElement(QRPaymentScreen, { initialMode: 'wallet', onBack })))
  expect(container.querySelector('#qr-wallet-tab-overview')?.getAttribute('aria-selected')).toBe('true')
  expect(container.querySelector('video')).toBeNull()
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
  await click('Back to Home')
  expect(onBack).toHaveBeenCalledOnce()
})

test('saving a wallet method preselects it in upcoming checkout', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await click('CDC Wallet')
  await click('Change default payment method'); await click('Google Pay')
  expect(preferenceMocks.save).toHaveBeenCalledExactlyOnceWith('ui-user', 'Google Pay')
  expect(container.querySelector('.qr-wallet-default-method')?.textContent).toContain('Google Pay')
  expect(container.textContent).toContain('Default payment method saved.')
  await click('Back to scanner'); await merchant(); await input('purchase-amount', '10')
  expect(container.querySelector('[aria-label="Select payment method"]')?.textContent).toContain('Google Pay')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(false)
  expect(commit).not.toHaveBeenCalled()
})

test('failed preference save retains the saved method and offers selection again', async () => {
  preferenceMocks.read.mockResolvedValue('Apple Pay')
  preferenceMocks.save.mockRejectedValueOnce(new Error('offline'))
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await click('CDC Wallet'); await click('Change default payment method'); await click('PayNow')
  expect(container.querySelector('.qr-wallet-default-method')?.textContent).toContain('Apple Pay')
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('could not be saved')
  expect(container.textContent).not.toContain('Default payment method saved.')
  await click('Change default payment method'); await click('PayNow')
  expect(container.querySelector('.qr-wallet-default-method')?.textContent).toContain('PayNow')
})

test('a missing or unavailable saved preference leaves normal method selection available', async () => {
  preferenceMocks.read.mockRejectedValueOnce(new Error('offline'))
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await merchant(); await input('purchase-amount', '10')
  expect(container.querySelector('[aria-label="Select payment method"]')?.textContent).toContain('Select payment method')
  await click('Select payment method'); await click('Debit / Credit Card')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(false)
  expect(commit).not.toHaveBeenCalled()
})

test('a late default preference never replaces a user method override', async () => {
  const props = { wallet, refreshWallet, enabled: true, onCommitted: vi.fn() }
  await act(async () => root.render(createElement(ScanAndPay, props)))
  await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('Debit / Credit Card')
  await act(async () => root.render(createElement(ScanAndPay, { ...props, defaultPaymentMethod: 'Google Pay' })))
  expect(container.querySelector('[aria-label="Select payment method"]')?.textContent).toContain('Debit / Credit Card')
  expect(commit).not.toHaveBeenCalled()
})

test('General transaction history opens the persisted receipt snapshot and returns to Wallet', async () => {
  const { stubStore } = await import('../src/contract/stubs/stubs')
  const record = stubStore.get('ui-user')!
  const originalTransactions = record.transactions
  const originalReceipts = record.receipts
  const snapshot = { transactionId: 'history-snapshot', merchantId: 'm2', merchantName: 'Recorded merchant name', stallNumber: '01-99', centreId: 'Recorded centre', amountCents: 1234, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 0, cashCents: 0, otherCents: 1234 }, pointsEarned: 18, at: Date.parse('2026-10-25T10:00:00Z'), simulated: true as const }
  record.transactions = [snapshot]
  record.receipts = [snapshot]
  try {
    await act(async () => root.render(createElement(QRPaymentScreen)))
    await click('CDC Wallet')
    await act(async () => container.querySelector<HTMLButtonElement>('.qr-wallet-history-list button')!.click())
    expect(container.querySelector('[aria-label="Digital receipt"]')?.textContent).toContain('Recorded merchant name')
    expect(container.querySelector('.qr-receipt-total')?.textContent).toContain('12.34')
    expect(container.querySelector('.qr-receipt-id')?.textContent).toContain('history-snapshot')
    await click('Return to Wallet')
    expect(container.querySelector('h1')?.textContent).toBe('Wallet')
    expect(container.querySelector('#qr-wallet-tab-overview')?.getAttribute('aria-selected')).toBe('true')
  } finally { record.transactions = originalTransactions; record.receipts = originalReceipts }
})


test('general voucher covers a smaller order without a payment method or negative total', async () => {
  voucherMocks.load.mockResolvedValue([{ voucherId: 'general-5', rewardId: 'r_hew_5', title: '$5 HawkeryEatWhere Voucher', faceValueCents: 500, expiresAt: Date.now() + 60000, status: 'available' }])
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'voucher-order' } })
  await renderPay(); await merchant(); await input('purchase-amount', '3')
  expect(container.querySelector('[aria-label="Select general voucher"]')?.textContent).toContain('You have 1 voucher available')
  await click('Select general voucher'); await click('$5 HawkeryEatWhere VoucherSGD 5.00›')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('Voucher applied, SGD3.00')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('Remaining to pay, SGD0.00')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).not.toContain('-')
  await slideConfirm()
  expect(commit).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ voucherId: 'general-5', amountCents: 300, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 300, otherCents: 0, cashCents: 0 } }) }))
})

test('general voucher selection resets CDC and PayNow amounts and supports removal', async () => {
  voucherMocks.load.mockResolvedValue([{ voucherId: 'general-2', rewardId: 'r_hew_2', title: '$2 HawkeryEatWhere Voucher', faceValueCents: 200, expiresAt: Date.now() + 60000, status: 'available' }])
  await renderPay(); await merchant(); await input('purchase-amount', '5')
  await click('Use CDC vouchers')
  await click('Select general voucher'); await click('$2 HawkeryEatWhere VoucherSGD 2.00›')
  expect(container.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false')
  await click('Use CDC vouchers')
  expect(container.querySelector<HTMLInputElement>('#cdc-amount')?.value).toBe('3.00')
  await click('Remove voucher')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('Remaining to pay, SGD2.00')
})

test('empty and failed voucher loads preserve checkout and offer retrieval retry', async () => {
  await renderPay(); await merchant()
  expect(container.querySelector('[aria-label="Select general voucher"]')?.textContent).toContain('No vouchers available')
  await click('Back to scanner')
  voucherMocks.load.mockRejectedValueOnce(new Error('offline'))
  await merchant()
  expect(container.textContent).toContain('Vouchers unavailable')
  await click('Retry vouchers')
  expect(container.textContent).toContain('No vouchers available')
  await input('purchase-amount', '1'); await click('Select payment method'); await click('Debit / Credit Card')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')?.disabled).toBe(false)
})

test('supermarket merchant mode scans voucher payloads and confirms the trusted value', async () => {
  const { default: MerchantCdcScreen } = await import('../src/features/qrpayment/MerchantCdcScreen')
  voucherMocks.inspect.mockResolvedValue({ amountCents: 500, title: '$5 FairPrice Voucher', merchantName: 'Market Pantry Supermarket' })
  voucherMocks.redeem.mockResolvedValue({ transactionId: 'supermarket-order' })
  await act(async () => root.render(createElement(MerchantCdcScreen, { onBack: vi.fn() })))
  await click('Supermarket merchant')
  await input('merchant-id', `HEW-VOUCHER:v1:${'a'.repeat(64)}`); await submit()
  expect(voucherMocks.inspect).toHaveBeenCalledWith('a'.repeat(64))
  expect(container.textContent).toContain('$5 FairPrice Voucher')
  await click('Confirm redemption')
  expect(voucherMocks.redeem).toHaveBeenCalledWith('a'.repeat(64))
  expect(container.textContent).toContain('Payment received!')
  expect(redeemQr).not.toHaveBeenCalled()
})

test.each([false, true])('HD camera continues scanning when optional autofocus fails, failure %s', async fails => {
  const { default: MerchantScanner } = await import('../src/features/qrpayment/MerchantScanner')
  const track = { getCapabilities: () => ({ focusMode: ['continuous'] }), stop: vi.fn(), applyConstraints: fails ? vi.fn().mockRejectedValue(new Error('Unsupported focus')) : vi.fn().mockResolvedValue(undefined) }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue(stream as unknown as MediaStream)
  const decode = vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockResolvedValue({ stop: vi.fn() } as never)
  await act(async () => root.render(createElement(MerchantScanner, { fullScreen: true, onMerchant: vi.fn() })))
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })
  expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'continuous' }] })
  expect(decode).toHaveBeenCalledOnce()
  await act(async () => root.render(null))
  expect(track.stop).toHaveBeenCalled()
})

test('a definitively rejected voucher unlocks checkout without replaying stale amounts', async () => {
  voucherMocks.load.mockResolvedValue([{ voucherId: 'general-5', rewardId: 'r_hew_5', title: '$5 HawkeryEatWhere Voucher', faceValueCents: 500, expiresAt: Date.now() + 60000, status: 'available' }])
  commit.mockResolvedValue({ ok: false, error: { kind: 'conflict' } })
  await renderPay(); await merchant(); await input('purchase-amount', '3')
  expect(container.querySelector('[aria-label="Select general voucher"]')?.textContent).toContain('You have 1 voucher available')
  await click('Select general voucher'); await click('$5 HawkeryEatWhere VoucherSGD 5.00›')
  await slideConfirm()
  expect(readPendingPurchase('ui-user')).toBeNull()
  await click('Back to checkout')
  expect(container.querySelector<HTMLInputElement>('#purchase-amount')?.disabled).toBe(false)
  expect(container.textContent).toContain('Select a payment method')
})

test.each(['NotAllowedError', 'PermissionDeniedError'])('Scan QR returns Home with a warning after %s and retries on reentry', async name => {
  vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(new DOMException('Camera denied', name))
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Scan QR')
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeTruthy()
  expect(container.querySelector('video')).toBeNull()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('Scan QR requires access to your device’s camera to work.')
  expect(commit).not.toHaveBeenCalled()
  await click('OK'); await click('Scan QR')
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2)
  expect(container.querySelector('video')).toBeTruthy()
  expect([...container.querySelectorAll('button')].some(button => button.textContent === 'Stop camera')).toBe(false)
  expect(container.querySelector<HTMLFormElement>('.qr-manual-form')?.hidden).toBe(true)
})

test('an unanswered camera prompt returns Home and a late stream is released', async () => {
  vi.useFakeTimers()
  let finish: (stream: MediaStream) => void = () => {}
  vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const stop = vi.fn()
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Scan QR')
  await act(async () => { vi.advanceTimersByTime(20000) })
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeTruthy()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('Scan QR requires access')
  await act(async () => finish({ getTracks: () => [{ stop }] } as unknown as MediaStream))
  expect(stop).toHaveBeenCalledOnce()
  expect(container.querySelector('video')).toBeNull()
})

test('leaving while permission is pending cannot redirect a reentered scanner', async () => {
  let reject: (reason: Error) => void = () => {}
  vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Scan QR'); await click('Close scanner and return to Home'); await click('Scan QR')
  await act(async () => reject(new DOMException('Late denial', 'NotAllowedError')))
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeNull()
  expect(container.querySelector('dialog[open]')).toBeNull()
})


test('an unlinked wallet cannot interrupt a pending camera permission decision', async () => {
  const { stubStore } = await import('../src/contract/stubs/stubs')
  const record = stubStore.get('ui-user')!
  record.walletLinked = false
  await unlinkHouseholdWallet()
  let reject: (reason: Error) => void = () => {}
  vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Scan QR')
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  await act(async () => reject(new DOMException('Denied', 'NotAllowedError')))
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeTruthy()
  expect(container.querySelector('dialog[open]')?.textContent).toContain('Scan QR requires access')
})


test('checkout shows voucher counts, downward selectors and only one payable total', async () => {
  const voucher = { rewardId: 'r_hew_2', title: '$2 HawkeryEatWhere Voucher', faceValueCents: 200, expiresAt: Date.now() + 60000, status: 'available' }
  voucherMocks.load.mockResolvedValue([{ ...voucher, voucherId: 'first' }, { ...voucher, voucherId: 'second' }])
  await renderPay(); await merchant(); await input('purchase-amount', '5')
  expect(container.querySelector('[aria-label="Select general voucher"]')?.textContent).toContain('You have 2 vouchers available')
  expect([...container.querySelectorAll('.qr-method-row .qr-method-arrow')].map(arrow => arrow.textContent)).toEqual(['⌄', '⌄'])
  const footer = container.querySelector('.qr-checkout-footer')!
  expect(footer.textContent).not.toContain('Total, SGD')
  expect(footer.textContent).toContain('Remaining to pay, SGD5.00')
  expect(footer.textContent).toContain('Simulated payment')
  await click('Select general voucher')
  expect(container.querySelector('[aria-label="Select general voucher"]')?.getAttribute('aria-expanded')).toBe('true')
})

test.each(['general', 'supermarket'] as const)('CDC %s generation shows a spinner through authorization and image creation, then counts down server expiry', async category => {
  vi.useFakeTimers()
  let authorize: (payment: unknown) => void = () => {}
  let renderImage: (image: string) => void = () => {}
  createQr.mockImplementationOnce(() => new Promise(resolve => { authorize = resolve }))
  generate.mockImplementationOnce(() => new Promise(resolve => { renderImage = resolve }))
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn() })))
  if (category === 'supermarket') await click('Supermarket CDC')
  await input('qr-display-amount', '5'); await click('Generate QR')
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'Generating QR code…')!
  expect(button.disabled).toBe(true)
  expect(button.getAttribute('aria-busy')).toBe('true')
  expect(button.querySelector('.qr-link-spinner')).toBeTruthy()
  await act(async () => authorize({ token: 'a'.repeat(64), amountCents: 500, category, status: 'pending', expiresAt: Date.now() + 45000 }))
  expect(button.querySelector('.qr-link-spinner')).toBeTruthy()
  await act(async () => renderImage('data:image/png;base64,generated'))
  expect(button.querySelector('.qr-link-spinner')).toBeNull()
  expect(button.getAttribute('aria-busy')).toBe('false')
  expect(container.querySelector('.qr-generate-code small')?.textContent).toBe('Expires in 45 seconds. Redeem once.')
  await act(async () => { vi.advanceTimersByTime(5000) })
  expect(container.querySelector('.qr-generate-code small')?.textContent).toBe('Expires in 40 seconds. Redeem once.')
  await act(async () => { vi.advanceTimersByTime(40000) })
  expect(container.querySelector('.qr-generate-code')).toBeNull()
  expect(container.textContent).toContain('This QR code has expired.')
})

test('CDC generation failure removes the spinner and allows retry', async () => {
  createQr.mockRejectedValueOnce(new Error('CDC service unavailable'))
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn() })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  expect(container.querySelector('.qr-link-spinner')).toBeNull()
  expect(container.querySelector('.qr-payment-progress')?.textContent).toContain('CDC service unavailable')
  await click('Back to QR')
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'Generate QR')!
  expect(button.disabled).toBe(false)
  await click('Generate QR')
  expect(container.querySelector('.qr-generate-code')).toBeTruthy()
})

test('CDC scan waits for confirmation and server rejection shows the shared failure animation', async () => {
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn() })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  const notify = watchQr.mock.calls.at(-1)![1]
  await act(async () => notify({ token: 'a'.repeat(64), amountCents: 500, category: 'general', expiresAt: Date.now() + 60000, status: 'scanned' }))
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('.qr-payment-progress h2')?.textContent).toBe('Processing payment')
  expect(container.textContent).toContain('Waiting for the merchant to confirm')
  expect(watchQr).toHaveBeenCalledTimes(1)
  await act(async () => notify({ token: 'a'.repeat(64), status: 'failed' }))
  expect(container.querySelector('.qr-payment-progress h2')?.textContent).toBe('Payment not completed')
  await click('Back to QR')
  expect(container.querySelector<HTMLInputElement>('#qr-display-amount')?.value).toBe('5')
  expect(commit).not.toHaveBeenCalled()
})

test('CDC connection loss does not claim a failed charge and a later confirmed commit still shows success', async () => {
  const paid = vi.fn()
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet, onBack: vi.fn(), onPaid: paid })))
  await input('qr-display-amount', '5'); await click('Generate QR')
  const notify = watchQr.mock.calls.at(-1)![1]
  const error = watchQr.mock.calls.at(-1)![2]
  await act(async () => error())
  expect(container.querySelector('.qr-payment-progress h2')?.textContent).toBe('Payment status unavailable')
  expect(container.textContent).toContain('Check your wallet or receipts')
  expect(paid).not.toHaveBeenCalled()
  await act(async () => notify({ token: 'a'.repeat(64), status: 'redeemed', transactionId: 'confirmed' }))
  expect(container.querySelector('.qr-payment-progress h2')?.textContent).toBe('Payment successful')
  await act(async () => error())
  expect(container.querySelector('.qr-payment-progress h2')?.textContent).toBe('Payment successful')
  expect(paid).toHaveBeenCalledOnce()
})

test('Gold checkout shows and submits immediate cashback with a net payment allocation', async () => {
  membershipMocks.load.mockResolvedValue({ name: 'Gold', min: 1500, voucherCents: 500, cashbackPercent: 5 })
  commit.mockResolvedValue({ ok: true, result: { transactionId: 'discounted' } })
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('Debit / Credit Card')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('Gold cashback applied, SGD−0.50')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('Remaining to pay, SGD9.50')
  await slideConfirm()
  expect(commit.mock.calls[0][0].payload).toMatchObject({ amountCents: 1000, cashbackCents: 50, allocation: { otherCents: 950 } })
})

test('membership failure blocks confirmation and retry restores the current tier discount', async () => {
  membershipMocks.load.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ name: 'Silver', min: 500, voucherCents: 200, cashbackPercent: 1 })
  await renderPay(); await merchant(); await input('purchase-amount', '10')
  await click('Select payment method'); await click('Debit / Credit Card')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(true)
  expect(container.textContent).toContain('Membership perks are unavailable')
  await click('Retry membership')
  expect(container.querySelector('.qr-checkout-footer')?.textContent).toContain('Remaining to pay, SGD9.90')
  expect(container.querySelector<HTMLInputElement>('.qr-confirm-slider input')!.disabled).toBe(false)
})
