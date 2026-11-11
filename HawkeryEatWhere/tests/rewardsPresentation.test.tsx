// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import RewardsScreen from '../src/features/rewards/RewardsScreen'
import VoucherCarousel from '../src/features/home/VoucherCarousel'
import { CATALOGUE, TIERS, tierFor } from '../src/features/rewards/rewardsData'
import type { RewardsModel } from '../src/features/rewards/rewardsStore'

const mocks = vi.hoisted(() => ({ model: null as RewardsModel | null, redeem: vi.fn() }))
vi.mock('../src/features/rewards/rewardsStore', () => ({ getModel: () => mocks.model, subscribe: () => () => {}, observeRewards: () => () => {}, retryRewards: vi.fn(), redeemReward: mocks.redeem }))
const empty: RewardsModel = { mode: 'live', pointsBalance: 5000, pointsEarnedYear: 1500, badges: [], streak: { current: 0, best: 0 }, vouchers: [], history: [], notice: null, canRetry: false }
beforeEach(() => { mocks.model = { ...empty }; mocks.redeem.mockReset().mockResolvedValue({ ok: true, voucher: {} }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

test('supermarket catalogue has only the requested denominations and four membership tiers', () => {
  const supermarkets = CATALOGUE.filter(reward => reward.brand)
  expect(supermarkets).toHaveLength(9)
  for (const brand of ['fairprice', 'shengsiong', 'coldstorage']) {
    expect(supermarkets.filter(reward => reward.brand === brand).map(reward => reward.faceValueCents)).toEqual([500, 1000, 2000])
  }
  expect(CATALOGUE.every(reward => reward.validityDays === 31)).toBe(true)
  expect(CATALOGUE.every(reward => reward.costPoints === reward.faceValueCents)).toBe(true)
  expect(CATALOGUE.filter(reward => reward.category === 'General').map(reward => reward.faceValueCents)).toEqual([200, 500, 1000])
  expect(new Set(CATALOGUE.map(reward => reward.id)).size).toBe(CATALOGUE.length)
  expect(TIERS.map(tier => tier.name)).toEqual(['Member', 'Silver', 'Gold', 'Platinum'])
  expect(tierFor(0).current.name).toBe('Member')
  expect(tierFor(500).current.name).toBe('Silver')
  expect(tierFor(1500).current.name).toBe('Gold')
  expect(tierFor(3500).next).toBeNull()
  expect(tierFor(7500).current.name).toBe('Platinum')
})

test('MyVouchers entry shows only owned vouchers and their persisted value and status', () => {
  mocks.model = { ...empty, vouchers: [{ voucherId: 'owned', rewardId: 'r_fairprice_10', title: '$10 FairPrice Voucher', costPoints: 2400, faceValueCents: 1000, issuedAt: Date.now(), expiresAt: Date.now() + 86400000, status: 'available' }] }
  const view = render(<RewardsScreen initialSection="Wallet" />)
  expect(screen.getByRole('region', { name: 'Reward wallet' })).toBeTruthy()
  expect(screen.getByText('$10 FairPrice Voucher')).toBeTruthy()
  expect(screen.getByText('$10.00')).toBeTruthy()
  expect(view.container.querySelector('.voucher-brand-icon')).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Available rewards' })).toBeNull()
})

test('featured voucher opens details without redeeming until explicit confirmation', async () => {
  render(<RewardsScreen initialRewardId="r_shengsiong_10" />)
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain('$10 Sheng Siong Voucher')
  expect(dialog.querySelector('.voucher-artwork-value')?.textContent).toContain('$10')
  expect(mocks.redeem).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Redeem for 1,000 pts' }))
  expect(mocks.redeem).toHaveBeenCalledWith(CATALOGUE.find(reward => reward.id === 'r_shengsiong_10'))
  await screen.findByText('Shiok! It’s yours.')
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Wallet', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Vouchers', exact: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('unavailable personal vouchers do not appear as an empty wallet', () => {
  mocks.model = { ...empty, mode: 'guest', notice: 'Rewards unavailable.', canRetry: true }
  render(<RewardsScreen initialSection="Wallet" />)
  expect(screen.getByText('Your vouchers are unavailable. Please retry above.')).toBeTruthy()
  expect(screen.queryByText(/Your reward wallet is empty/)).toBeNull()
})

test('All is the default voucher filter and Points keeps only points activity', () => {
  const view = render(<RewardsScreen />)
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['All', 'Supermarket', 'General'])
  expect(screen.getByRole('tab', { name: 'All' }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByText('$2 HawkeryEatWhere Voucher')).toBeTruthy()
  expect(screen.getByText('$5 FairPrice Voucher')).toBeTruthy()
  expect(view.container.querySelectorAll('.reward-card')).toHaveLength(CATALOGUE.length)
  fireEvent.click(screen.getByRole('tab', { name: 'General' }))
  expect(screen.getByText('$2 HawkeryEatWhere Voucher')).toBeTruthy()
  expect(screen.queryByText('$5 FairPrice Voucher')).toBeNull()
  expect(view.container.querySelectorAll('.voucher-general-art')).toHaveLength(3)
  fireEvent.click(screen.getByRole('tab', { name: 'Supermarket' }))
  expect(screen.queryByText('$2 HawkeryEatWhere Voucher')).toBeNull()
  expect(screen.getByText('$5 FairPrice Voucher')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: 'All' }))
  expect(view.container.querySelectorAll('.reward-card')).toHaveLength(CATALOGUE.length)
  fireEvent.click(screen.getByRole('button', { name: 'Points', exact: true }))
  expect(view.container.querySelector('.tier-bar')).toBeNull()
  expect(view.container.querySelector('.streak-panel')).toBeNull()
  expect(screen.queryByText('day streak')).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Badges' })).toBeNull()
  expect(screen.queryByText('First Bite')).toBeNull()
  expect(screen.getByRole('region', { name: 'Hawker Points' })).toBeTruthy()
  expect(screen.getAllByRole('progressbar')).toHaveLength(1)
})

test('voucher rotation runs every five seconds and pauses for focus and manual control', () => {
  vi.useFakeTimers()
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(() => {})
  render(<VoucherCarousel onReward={vi.fn()} />)
  act(() => { vi.advanceTimersByTime(5000) })
  expect(scroll).toHaveBeenCalledOnce()
  expect(screen.getByLabelText('Voucher 2 of 3')).toBeTruthy()
  fireEvent.focus(screen.getByRole('button', { name: 'View $10 FairPrice Voucher' }))
  act(() => { vi.advanceTimersByTime(10000) })
  expect(scroll).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Next voucher' }))
  expect(screen.getByLabelText('Voucher 3 of 3')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Resume voucher rotation' }))
  act(() => { vi.advanceTimersByTime(5000) })
  expect(screen.getByLabelText('Voucher 1 of 3')).toBeTruthy()
})

test('reduced motion disables automatic rotation while manual browsing remains available', () => {
  vi.useFakeTimers()
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList)
  const scroll = vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(() => {})
  render(<VoucherCarousel onReward={vi.fn()} />)
  act(() => { vi.advanceTimersByTime(15000) })
  expect(scroll).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Next voucher' }))
  expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }))
})

test('membership banner lists yearly thresholds and closes with button, swipe or Escape', () => {
  render(<RewardsScreen initialSection="Points" />)
  const open = screen.getByRole('button', { name: 'View membership tiers' })
  open.focus()
  fireEvent.click(open)
  let banner = screen.getByRole('dialog', { name: 'Your membership tiers' })
  for (const text of ['0 points', '500 points', '1,500 points', '3,500 points', 'No perks', 'Free $2 General Voucher', '1% cashback', 'Free $5 General Voucher', '5% cashback', 'Free $10 General Voucher', '10% cashback']) expect(banner.textContent).toContain(text)
  expect(banner.textContent).not.toContain('Based on Hawker Points')
  expect(banner.textContent).not.toContain('Cashback immediately reduces')
  const gold = [...banner.querySelectorAll('li')].find(row => row.querySelector('strong')?.textContent === 'Gold')!
  expect([...gold.querySelectorAll('p')].map(row => row.textContent)).toEqual(['Free $5 General Voucher', '5% cashback'])
  fireEvent.click(screen.getByRole('button', { name: 'Close membership tiers' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(open)
  fireEvent.click(open)
  banner = screen.getByRole('dialog')
  banner.setPointerCapture = vi.fn()
  banner.releasePointerCapture = vi.fn()
  fireEvent.pointerDown(banner, { pointerId: 1, button: 0, clientY: 150 })
  fireEvent.pointerUp(banner, { pointerId: 1, clientY: 80 })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(open)
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('a rejected catalogue reward reports service availability without claiming redemption eligibility', async () => {
  mocks.redeem.mockResolvedValue({ ok: false, reason: 'validation' })
  render(<RewardsScreen initialRewardId="r_fairprice_5" />)
  fireEvent.click(screen.getByRole('button', { name: 'Redeem for 500 pts' }))
  await screen.findByRole('alert')
  expect(screen.getByRole('alert').textContent).toBe('This voucher is unavailable from the rewards service. Please try again later.')
  expect(screen.queryByText('You have enough Hawker Points for this reward.')).toBeNull()
  expect(screen.queryByText('Shiok! It’s yours.')).toBeNull()
})

test('tier follows annual earned points rather than current or peak spendable balance', () => {
  mocks.model = { ...empty, pointsBalance: 100, pointsEarnedYear: 1600 }
  const view = render(<RewardsScreen />)
  expect(screen.getByRole('img', { name: 'Gold membership' })).toBeTruthy()
  mocks.model = { ...empty, pointsBalance: 6000, pointsEarnedYear: 1600 }
  view.rerender(<RewardsScreen />)
  expect(screen.getByRole('img', { name: 'Gold membership' })).toBeTruthy()
  mocks.model = { ...empty, pointsBalance: 200, pointsEarnedYear: 3500 }
  view.rerender(<RewardsScreen />)
  expect(screen.getByRole('img', { name: 'Platinum membership' })).toBeTruthy()
})

test('only an available supermarket voucher offers QR redemption in its details', async () => {
  const vouchers = CATALOGUE.filter(reward => ['r_hew_5', 'r_fairprice_5'].includes(reward.id)).map(reward => ({ voucherId: reward.id, rewardId: reward.id, title: reward.title, faceValueCents: reward.faceValueCents, costPoints: reward.costPoints, issuedAt: Date.now(), expiresAt: Date.now() + 86400000, status: 'available' as const }))
  mocks.model = { ...empty, vouchers }
  render(<RewardsScreen initialSection="Wallet" />)
  fireEvent.click(screen.getByRole('button', { name: /\$5 HawkeryEatWhere Voucher/ }))
  expect(screen.queryByRole('button', { name: 'Redeem Voucher' })).toBeNull()
  expect(screen.getByText('Apply this general voucher at merchant checkout.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Back to vouchers' }))
  fireEvent.click(screen.getByRole('button', { name: /\$5 FairPrice Voucher/ }))
  expect(screen.getByRole('button', { name: 'Redeem Voucher' })).toBeTruthy()
})

test.each(['used', 'expired'] as const)('a %s supermarket voucher has details without redemption', status => {
  mocks.model = { ...empty, vouchers: [{ voucherId: 'inactive', rewardId: 'r_fairprice_5', title: '$5 FairPrice Voucher', faceValueCents: 500, costPoints: 500, issuedAt: Date.now(), expiresAt: status === 'expired' ? 1 : Date.now() + 86400000, status }] }
  render(<RewardsScreen initialSection="Wallet" />)
  fireEvent.click(screen.getByRole('button', { name: /\$5 FairPrice Voucher/ }))
  expect(screen.queryByRole('button', { name: 'Redeem Voucher' })).toBeNull()
})


test('redemption hides eligibility feedback and shows a button spinner until the request settles', async () => {
  let finish: (value: unknown) => void = () => {}
  mocks.redeem.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const view = render(<RewardsScreen initialRewardId="r_hew_2" />)
  expect(screen.getByText('You have enough Hawker Points for this reward.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Redeem for 200 pts' }))
  const button = screen.getByRole('button', { name: 'Redeeming…' })
  expect(button.hasAttribute('disabled')).toBe(true)
  expect(button.getAttribute('aria-busy')).toBe('true')
  expect(button.querySelector('.rewards-button-spinner')).toBeTruthy()
  mocks.model = { ...empty, pointsBalance: 0 }
  view.rerender(<RewardsScreen initialRewardId="r_hew_2" />)
  expect(document.querySelector('.rewards-eligibility')).toBeNull()
  await act(async () => finish({ ok: false, reason: 'conflict' }))
  expect(screen.getByRole('alert').textContent).toContain('not have enough')
  expect(document.querySelector('.rewards-button-spinner')).toBeNull()
  expect(document.querySelector('.rewards-eligibility')).toBeNull()
})


test('an unexpected redemption failure clears its spinner and displays retry feedback', async () => {
  mocks.redeem.mockRejectedValueOnce(new Error('offline'))
  render(<RewardsScreen initialRewardId="r_hew_2" />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Redeem for 200 pts' })))
  expect(screen.getByRole('alert').textContent).toContain('unavailable right now')
  expect(screen.getByRole('button', { name: 'Redeem for 200 pts' }).hasAttribute('disabled')).toBe(false)
  expect(document.querySelector('.rewards-button-spinner')).toBeNull()
})

test('points expiry text explains the membership icon while keeping the annual expiry date', () => {
  render(<RewardsScreen />)
  expect(screen.getByText('Points expire on 31 December each year. Tap on Membership Icon to view other tiers.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'View membership tiers' }))
  expect(screen.getByRole('dialog', { name: 'Your membership tiers' })).toBeTruthy()
})
