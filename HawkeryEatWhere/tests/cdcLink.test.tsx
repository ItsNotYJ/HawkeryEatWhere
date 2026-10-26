// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import QRPaymentScreen from '../src/features/qrpayment/QRPaymentScreen'

const mocks = vi.hoisted(() => ({ readWallet: vi.fn(), link: vi.fn(), events: vi.fn(), unlink: vi.fn(), auth: { currentUser: { uid: 'link-user' } } }))
vi.mock('../src/lib/firebase', () => ({ auth: mocks.auth, firebaseApp: null }))
vi.mock('../src/features/qrpayment/cdcWalletService', () => ({
  readWallet: mocks.readWallet,
  linkHouseholdWallet: mocks.link,
  unlinkHouseholdWallet: mocks.unlink,
  listWalletEvents: mocks.events,
  usesRealPayments: false,
  expiringSoon: () => ({ general: false, supermarket: false }),
}))
vi.mock('../src/features/qrpayment/transactionService', () => ({ listTransactions: async () => [], readReceipt: vi.fn() }))
vi.mock('../src/contract/provider', () => ({ getOperations: vi.fn() }))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn() } }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const wallet = { generalCents: 20000, supermarketCents: 10000, generalExpiry: Date.now() + 86400000, supermarketExpiry: Date.now() + 86400000, householdId: 'demo-link-user', simulated: true as const }
let container: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_FORCE_CDC_LINK_PROMPT', 'false')
  localStorage.clear()
  mocks.auth.currentUser.uid = 'link-user'
  mocks.readWallet.mockReset().mockResolvedValue(null)
  mocks.events.mockReset().mockResolvedValue([])
  mocks.unlink.mockReset().mockImplementation(async () => {
    mocks.readWallet.mockResolvedValue(null)
    return { ok: true, result: null }
  })
  mocks.link.mockReset().mockImplementation(async () => {
    mocks.readWallet.mockResolvedValue(wallet)
    return { ok: true, result: wallet }
  })
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(() => new Promise(() => {})) } })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })
async function click(text: string) {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === text || item.getAttribute('aria-label') === text)
  expect(button, text).toBeTruthy()
  await act(async () => button!.click())
}
async function advance(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
async function render() { await act(async () => root.render(createElement(QRPaymentScreen))) }
async function reenter() {
  act(() => root.unmount())
  root = createRoot(container)
  await render()
}
async function openInvitation() {
  await click('CDC Wallet'); await click('General CDC'); await click('Link CDC Wallet')
}
async function consent() {
  await click('Link CDC Wallet')
  expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
  await advance(900)
  expect(container.querySelector('h1')?.textContent).toBe('Link CDC Wallet to HawkeryEatWhere Singapore')
}

test('linking from direct Wallet entry returns to Wallet without starting a camera', async () => {
  await act(async () => root.render(createElement(QRPaymentScreen, { initialMode: 'wallet' })))
  await click('General CDC')
  await click('Link CDC Wallet')
  await consent()
  await click('Cancel')
  expect(container.querySelector('.qr-wallet-screen')).toBeTruthy()
  await click('General CDC')
  await click('Link CDC Wallet')
  await consent()
  await click('Confirm and link')
  await advance(2200)
  expect(container.textContent).toContain('Returning to your wallet')
  await click('Return to Wallet')
  expect(container.querySelector('.qr-wallet-screen')).toBeTruthy()
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
})

test('unlinked users start scanning and can explicitly consent to link from their wallet', async () => {
  await render()
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  await openInvitation()
  expect(container.textContent).toContain('Pay more easily with CDC')
  expect(mocks.link).not.toHaveBeenCalled()
  await consent()
  expect(container.textContent).toContain('All permissions are required to link. You may cancel the link anytime. (Simulated CDC link flow)')
  const permissions = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
  expect(permissions).toHaveLength(3)
  for (const input of permissions) { expect(input.checked).toBe(true); expect(input.disabled).toBe(true); input.click(); expect(input.checked).toBe(true) }
  expect(mocks.link).not.toHaveBeenCalled()
  await click('Confirm and link')
  expect(mocks.link).toHaveBeenCalledTimes(1)
  expect(container.textContent).toContain('Linking your CDC wallet')
  await advance(2199)
  expect(container.textContent).not.toContain('Congratulations!')
  await advance(1)
  expect(container.textContent).toContain('Congratulations! Your CDC wallet is linked')
  expect(container.querySelector('.qr-link-confetti')).toBeTruthy()
  const balances = [...container.querySelectorAll('.qr-link-balances > div')].map(row => row.textContent)
  expect(balances[0]).toContain('General CDC Vouchers')
  expect(balances[0]).toContain('200.00')
  expect(balances[1]).toContain('Supermarket CDC Vouchers')
  expect(balances[1]).toContain('100.00')
  await advance(5999)
  expect(container.textContent).toContain('Congratulations! Your CDC wallet is linked')
  await advance(1)
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('[aria-label="CDC Wallet"]')?.textContent).toBe('')
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="CDC Wallet"]')!.click())
  await click('General CDC')
  expect(container.textContent).toContain('200.00')
  expect(mocks.link).toHaveBeenCalledTimes(1)
})

test('declining keeps scanning available and wallet entry can reopen the link flow', async () => {
  await render(); await openInvitation()
  await click('Not now')
  expect(container.querySelector('video')).toBeTruthy()
  expect(mocks.link).not.toHaveBeenCalled()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="CDC Wallet"]')!.click())
  await click('General CDC')
  await click('Link CDC Wallet')
  await consent()
  await click('Cancel')
  expect(container.querySelector('video')).toBeTruthy()
  expect(mocks.link).not.toHaveBeenCalled()
})

test('Scan QR stays camera first across visits and accounts after declining explicit linking', async () => {
  await render(); await openInvitation()
  await click('Not now')
  expect(localStorage.getItem('hew-cdc-link-dismissed-link-user')).toBe('true')
  await reenter()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  sessionStorage.clear()
  await reenter()
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  mocks.auth.currentUser.uid = 'another-user'
  await reenter()
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  await openInvitation()
  expect(container.textContent).toContain('Pay more easily with CDC')
})

test('legacy prompt override cannot interrupt camera entry or prevent explicit linking', async () => {
  localStorage.setItem('hew-cdc-link-dismissed-link-user', 'true')
  vi.stubEnv('VITE_FORCE_CDC_LINK_PROMPT', 'true')
  await render()
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  await openInvitation()
  expect(container.textContent).toContain('Pay more easily with CDC')
  await click('Not now')
  await reenter()
  expect(container.querySelector('video')).toBeTruthy()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
})

test('blocked browser storage still allows dismissal for the mounted screen', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => { throw new Error('Storage blocked') },
    setItem: () => { throw new Error('Storage blocked') },
  })
  await render(); await openInvitation()
  await click('Not now')
  expect(container.querySelector('video')).toBeTruthy()
  expect(mocks.link).not.toHaveBeenCalled()
})

test('unlink failure preserves wallet access, retry removes CDC actions and leaves manual relinking available', async () => {
  mocks.readWallet.mockResolvedValue(wallet)
  mocks.unlink.mockResolvedValueOnce({ ok: false, error: { kind: 'internal' } })
  await render()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="CDC Wallet"]')!.click())
  await click('General CDC')
  expect(container.querySelector('.qr-wallet-generate')).toBeTruthy()
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Wallet settings"]')!.click())
  await click('Unlink CDC Wallet'); await click('Confirm unlink')
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('could not be unlinked')
  expect(container.querySelectorAll('.qr-wallet-category-details')).toHaveLength(2)
  await click('Confirm unlink')
  expect(container.textContent).toContain('CDC wallet unlinked.')
  expect(container.querySelectorAll('.qr-wallet-category-details')).toHaveLength(0)
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Back to Wallet"]')!.click())
  expect(container.querySelector('.qr-wallet-generate')).toBeNull()
  expect(container.textContent).toContain('You have not linked your CDC wallet.')
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  await click('Link CDC Wallet')
  expect(container.textContent).toContain('Pay more easily with CDC')
})

test('a failed link stays on consent and retries without showing a false success', async () => {
  mocks.link.mockResolvedValueOnce({ ok: false, error: { kind: 'internal' } })
  await render(); await openInvitation(); await consent(); await click('Confirm and link'); await advance(2200)
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('could not be linked')
  expect(container.textContent).not.toContain('Congratulations!')
  await click('Confirm and link'); await advance(2200)
  expect(container.textContent).toContain('Congratulations!')
  expect(mocks.link).toHaveBeenCalledTimes(2)
})

test('existing wallets skip the prompt, read failures never start linking, and leaving cancels redirects', async () => {
  mocks.readWallet.mockResolvedValueOnce(wallet)
  await render()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  await act(async () => root.render(null))
  mocks.readWallet.mockRejectedValueOnce(new Error('permission-denied'))
  await render()
  expect(container.querySelector('.qr-link-screen')).toBeNull()
  expect(mocks.link).not.toHaveBeenCalled()
  await act(async () => root.render(null))
  await render(); await openInvitation(); await consent()
  await act(async () => root.render(null))
  await advance(10000)
  expect(mocks.link).not.toHaveBeenCalled()
  expect(container.textContent).toBe('')
})
