// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import HomeScreen from '../src/features/home/HomeScreen'

vi.mock('../src/features/auth/SettingsScreen', () => ({ default: () => <h1>Settings account</h1> }))
vi.mock('../src/features/trails/TrailsScreen', () => ({ default: ({ initialView }: { initialView: string }) => <h1>Trails {initialView}</h1> }))
vi.mock('../src/features/qrpayment/cdcQrService', () => ({ hasMerchantAccess: async () => false }))
const mocks = vi.hoisted(() => ({
  retry: vi.fn(),
  model: { mode: 'live', pointsBalance: 0, pointsEarnedYear: 0, notice: null as string | null, canRetry: false },
}))
vi.mock('../src/features/rewards/rewardsStore', () => ({ subscribe: () => () => {}, getModel: () => mocks.model, observeRewards: () => () => {}, retryRewards: mocks.retry }))
vi.mock('../src/features/rewards/RewardsScreen', () => ({ default: ({ initialSection, initialRewardId }: { initialSection: string; initialRewardId?: string }) => <><h1>Rewards</h1><p>{initialSection}</p><p>{initialRewardId}</p></> }))
vi.mock('../src/features/home/NearbyMap', () => ({ default: ({ onOpen }: { onOpen: () => void }) => <button onClick={() => onOpen()}>Open nearby map</button> }))
vi.mock('../src/features/home/HomeFavourites', () => ({ default: ({ onViewAll, onCentre }: { onViewAll: () => void; onCentre: (id: string) => void }) => <><button onClick={onViewAll}>Favourite locations</button><button onClick={() => onCentre('nea_2')}>Saved Maxwell</button></> }))
vi.mock('../src/features/qrpayment/QRPaymentScreen', () => ({ default: ({ initialMode, onBack }: { initialMode: string; onBack: () => void }) => <><h1>{initialMode === 'wallet' ? 'Wallet' : 'Scanner'}</h1><button onClick={() => onBack()}>Back to Home</button></> }))
vi.mock('../src/features/search/SearchScreen', () => ({ default: ({ onBack, initialQuery, initialSaved }: { onBack: () => void; initialQuery: string; initialSaved: boolean }) => <><p>{initialSaved ? 'Saved centres' : initialQuery}</p><button onClick={onBack}>Back to Home</button></> }))
beforeEach(() => { mocks.model = { mode: 'live', pointsBalance: 0, pointsEarnedYear: 0, notice: null, canRetry: false }; mocks.retry.mockClear() })
afterEach(cleanup)

test('Search hides navigation and returns to Home using the shared fullscreen shell', () => {
  const view = render(<HomeScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Search', exact: true }))
  expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull()
  expect(view.container.querySelector('.home-screen-scanner')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }))
  expect(screen.getByRole('heading', { name: /Make room/ })).toBeTruthy()
  expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeTruthy()
  expect(view.container.querySelector('.home-screen-scanner')).toBeNull()
})

test('home removes search and opens favourites directly', () => {
  render(<HomeScreen />)
  expect(screen.queryByRole('searchbox')).toBeNull()
  expect(screen.queryByText(/Payments, CDC and rewards are simulated/)).toBeNull()
  expect(screen.queryByRole('button', { name: /Explore all rewards/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Favourite locations/ }))
  expect(screen.getByText('Saved centres')).toBeTruthy()
})

test('home opens Wallet directly and the navigation scan entry resets to scanning', () => {
  render(<HomeScreen />)
  fireEvent.click(screen.getByRole('button', { name: /MyWallet/ }))
  expect(screen.getByRole('heading', { name: 'Wallet' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }))
  fireEvent.click(screen.getByRole('button', { name: 'Scan QR', exact: true }))
  expect(screen.getByRole('heading', { name: 'Scanner' })).toBeTruthy()
})

test('zero points remain visible and rewards are reachable', () => {
  render(<HomeScreen />)
  expect(screen.getByRole('status').textContent).toBe('0')
  fireEvent.click(screen.getByRole('button', { name: 'Redeem Hawker Points' }))
  expect(screen.getByRole('heading', { name: 'Rewards' })).toBeTruthy()
})

test('loading and unavailable points do not show a fabricated balance or block discovery', () => {
  mocks.model = { ...mocks.model, mode: 'loading' }
  const view = render(<HomeScreen />)
  expect(screen.getByRole('status').textContent).toContain('Loading')
  mocks.model = { mode: 'guest', pointsBalance: 0, pointsEarnedYear: 0, notice: 'Points unavailable.', canRetry: true }
  view.rerender(<HomeScreen />)
  expect(screen.getByText('Points unavailable.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Retry points' }))
  expect(mocks.retry).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Open nearby map' }))
  expect(screen.getByRole('button', { name: 'Back to Home' })).toBeTruthy()
})


test('personal voucher and points shortcuts open their own rewards sections', () => {
  render(<HomeScreen />)
  fireEvent.click(screen.getByRole('button', { name: /MyVouchers/ }))
  expect(screen.getByText('Wallet')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Home', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'View Member membership' }))
  expect(screen.getByText('Points')).toBeTruthy()
})

test('featured voucher opens its specific reward details', () => {
  render(<HomeScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'View $10 FairPrice Voucher' }))
  expect(screen.getByText('r_fairprice_10')).toBeTruthy()
})

test('home shortcuts open Challenges and Explore, while main navigation resets to Explore', () => {
  render(<HomeScreen />)
  fireEvent.click(screen.getByRole('button', { name: /MyChallenges/ }))
  expect(screen.getByRole('heading', { name: 'Trails Challenges' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Home', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: /MyTrails/ }))
  expect(screen.getByRole('heading', { name: 'Trails Explore' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Home', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: /MyChallenges/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Trails', exact: true }))
  expect(screen.getByRole('heading', { name: 'Trails Explore' })).toBeTruthy()
})


test('six tab navigation opens Settings and marks it as current', () => {
  render(<HomeScreen />)
  const nav = screen.getByRole('navigation', { name: 'Main navigation' })
  expect(nav.querySelectorAll('button')).toHaveLength(6)
  fireEvent.click(screen.getByRole('button', { name: 'Settings', exact: true }))
  expect(screen.getByRole('heading', { name: 'Settings account' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Settings', exact: true }).getAttribute('aria-current')).toBe('page')
})
