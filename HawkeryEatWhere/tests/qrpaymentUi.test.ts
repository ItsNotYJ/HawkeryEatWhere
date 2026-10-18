// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BrowserQRCodeReader } from '@zxing/browser'
import ScanAndPay from '../src/features/qrpayment/ScanAndPay'
import GenerateCdcQr from '../src/features/qrpayment/GenerateCdcQr'
import QRPaymentScreen from '../src/features/qrpayment/QRPaymentScreen'
import { readPendingPurchase } from '../src/features/qrpayment/pendingPurchase'

const { commit, generate } = vi.hoisted(() => ({ commit: vi.fn(), generate: vi.fn() }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'ui-user' } }, firebaseApp: null }))
vi.mock('../src/contract/provider', () => ({ getOperations: () => ({ commitSimulatedPurchase: commit }) }))
vi.mock('qrcode', () => ({ default: { toDataURL: generate } }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('navigator', Object.create(navigator, { mediaDevices: { value: { getUserMedia: vi.fn(() => new Promise(() => {})) } } }))
  commit.mockReset(); generate.mockReset(); sessionStorage.clear()
  generate.mockResolvedValue('data:image/png;base64,demo')
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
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
async function renderPay() { await act(async () => root.render(createElement(ScanAndPay, { wallet, enabled: true, onCommitted: vi.fn().mockResolvedValue(undefined) }))) }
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
test('failure keeps the same request for retry, including after remount', async () => {
  commit.mockResolvedValueOnce({ ok: false, error: { kind: 'internal' } }).mockResolvedValueOnce({ ok: true, result: { transactionId: 'txn', pointsEarned: 10, walletBalanceCents: 20000 } })
  await renderPay(); await merchant(); await input('purchase-amount', '10'); await submit(); await click('Select payment methods›'); await click('Card›'); await click('Review purchase')
  await slideConfirm()
  expect(container.textContent).toContain('Purchase not completed')
  const first = commit.mock.calls[0][0]
  expect(readPendingPurchase('ui-user')?.requestId).toBe(first.requestId)
  await act(async () => root.render(null)); await renderPay()
  await slideConfirm()
  expect(commit.mock.calls[1][0]).toEqual(first)
  expect(readPendingPurchase('ui-user')).toBeNull()
})
test('display only mode renders QR without a purchase call or wallet mutation', async () => {
  const frozen = Object.freeze({ ...wallet })
  await act(async () => root.render(createElement(GenerateCdcQr, { wallet: frozen })))
  await input('qr-display-amount', '1.25')
  expect(generate).toHaveBeenCalledWith('HEW-CDC-DISPLAY:125')
  expect(container.querySelector('img')).toBeTruthy()
  await input('qr-display-amount', '201')
  await act(async () => container.querySelector('#qr-display-amount')!.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
  expect(container.querySelector('img')).toBeNull()
  expect(container.textContent).toContain('exceeds the available CDC balance')
  expect(commit).not.toHaveBeenCalled()
  expect(frozen).toEqual(wallet)
})
test('empty history has no receipt', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  expect(container.querySelector('.qr-wallet-screen')).toBeNull()
  expect(container.querySelector('[aria-label="Digital receipt"]')).toBeNull()
})

test('Scan QR hides tab navigation, skip opens payment, and Back restores Home', async () => {
  vi.spyOn(BrowserQRCodeReader.prototype, 'decodeFromStream').mockImplementation(() => new Promise(() => {}))
  const { default: HomeScreen } = await import('../src/features/home/HomeScreen')
  await act(async () => root.render(createElement(HomeScreen)))
  await click('Scan QR')
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeNull()
  expect(container.querySelector('video[aria-label="Merchant QR camera preview"]')).toBeTruthy()
  expect(container.querySelector('.qr-wallet-screen')).toBeNull()
  await click('Skip scanning')
  expect(container.querySelector('#purchase-amount')).toBeTruthy()
  expect(container.textContent).toContain('Uncle Lim Chicken Rice')
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Close scanner and return to Home"]')!.click())
  expect(container.querySelector('nav[aria-label="Main navigation"]')).toBeTruthy()
  expect(commit).not.toHaveBeenCalled()
})

test('CDC Wallet opens separately from the scanner and Back returns to scanning', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await click('CDC Wallet')
  expect(container.querySelector('.qr-wallet-screen')).toBeTruthy()
  expect(container.querySelector('.qr-skip')).toBeNull()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to scanner"]')!.click())
  expect(container.querySelector('.qr-skip')).toBeTruthy()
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


test('temporary local wallet provides two hundred dollars at checkout', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen)))
  await click('Skip scanning'); await input('purchase-amount', '8.50'); await submit()
  expect(container.querySelector('.qr-cdc-row')?.textContent).toContain('200.00')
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
  await act(async () => resolveOld(oldStream))
  expect(oldStop).toHaveBeenCalled()
  expect(activeStop).not.toHaveBeenCalled()
  expect(decoderStop).not.toHaveBeenCalled()
  expect(container.querySelector<HTMLVideoElement>('video')!.srcObject).toBe(activeStream)
  await act(async () => root.render(null))
  expect(activeStop).toHaveBeenCalled()
})


test('wallet shows one remaining balance and settings separately from history', async () => {
  const { default: CdcWalletView } = await import('../src/features/qrpayment/CdcWalletView')
  const back = vi.fn(), refresh = vi.fn()
  const events = [{ id: 'credit', kind: 'credit' as const, generalDeltaCents: 20000, supermarketDeltaCents: 0, reason: 'link', at: Date.now() }]
  await act(async () => root.render(createElement(CdcWalletView, { wallet, events, transactions: [], loading: false, linking: false, onBack: back, onRefresh: refresh, onLink: vi.fn(), onGenerate: vi.fn(), onReceipt: vi.fn() })))
  expect(container.textContent).toContain('Remaining CDC vouchers')
  expect(container.querySelector('[aria-label="CDC transaction history"]')).toBeTruthy()
  expect(container.querySelector('.qr-wallet-settings')).toBeNull()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Wallet settings"]')!.click())
  expect(container.textContent).toContain('Wallet settings')
  expect(container.querySelector('.qr-wallet-history-list')).toBeNull()
  await click('Refresh wallet')
  expect(refresh).toHaveBeenCalledTimes(1)
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to CDC wallet"]')!.click())
  expect(container.querySelector('.qr-wallet-history-list')).toBeTruthy()
})
