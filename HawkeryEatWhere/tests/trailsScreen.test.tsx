// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { TrailsProgress } from '../src/features/trails/trailsService'

// Progress reads and commits are replaced. Pure rules and the seed stay real.
const load = vi.fn<() => Promise<TrailsProgress>>()
const advance = vi.fn()
const getStreak = vi.fn()
const locate = vi.fn()
let permission: EventTarget & { state: PermissionState }
vi.mock('../src/features/search/locationSession', () => ({ requestDeviceLocation: () => locate() }))
vi.mock('../src/features/trails/trailsService', async (original) => ({
  ...(await original<typeof import('../src/features/trails/trailsService')>()),
  loadTrailsProgress: () => load(),
  advanceProgress: (...args: unknown[]) => advance(...args),
}))
vi.mock('../src/features/trails/seams/trailsStreak', () => ({ realTrailsStreakSeam: { getStreak: () => getStreak() } }))
vi.mock('../src/features/trails/TrailStopsMap', () => ({ default: () => null }))

const { default: TrailsScreen } = await import('../src/features/trails/TrailsScreen')

const empty: TrailsProgress = { trails: [], challenges: [], badgeIds: [] }
beforeEach(() => {
  load.mockReset().mockResolvedValue(empty)
  advance.mockReset()
  getStreak.mockReset().mockResolvedValue({ count: 0 })
  locate.mockReset().mockResolvedValue(null)
  permission = Object.assign(new EventTarget(), { state: 'prompt' as PermissionState })
  vi.stubGlobal('navigator', { permissions: { query: vi.fn().mockResolvedValue(permission) } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('filters combine, show a no results message and clear back to every trail', async () => {
  render(<TrailsScreen />)
  expect(await screen.findByText('Tanjong Pagar classics')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'East', exact: true }))
  expect(screen.queryByText('Tanjong Pagar classics')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Easy', exact: true }))
  fireEvent.click(screen.getByText('More filters'))
  fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'Classic dishes' } })
  expect(screen.getByText(/No trails match these filters/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.getByText('Tanjong Pagar classics')).toBeTruthy()
})

test('empty progress shows empty states and no fabricated badge or streak', async () => {
  render(<TrailsScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  expect(await screen.findByText(/No badges earned yet/)).toBeTruthy()
  expect(await screen.findByText(/No active dining streak/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  expect(screen.getByText(/No trail history yet/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Find a trail' }))
  expect(screen.getByRole('heading', { name: 'Find your next trail' })).toBeTruthy()
})

test('a failed read shows an error with retry and never the old value', async () => {
  load.mockRejectedValueOnce(new Error('offline'))
  getStreak.mockRejectedValueOnce(new Error('offline'))
  render(<TrailsScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  expect(await screen.findByText(/dining streak could not be loaded/)).toBeTruthy()
  expect(screen.queryByText(/day dining streak/)).toBeNull()
  for (const retry of screen.getAllByRole('button', { name: 'Try again' })) fireEvent.click(retry)
  expect(await screen.findByText(/No active dining streak/)).toBeTruthy()
  expect(await screen.findByText(/No badges earned yet/)).toBeTruthy()
})

test('a second open trail blocks start, and a rejected join shows the server message', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-heritage-walk', status: 'paused', completedStopIds: [] }] })
  advance.mockResolvedValue({ ok: false, error: { kind: 'validation', message: 'You have already joined this challenge.' } })
  render(<TrailsScreen />)
  fireEvent.click(await screen.findByRole('button', { name: /Tanjong Pagar classics/ }))
  expect(screen.getByText(/Only one active trail is allowed/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Start trail' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Close trail details' }))
  fireEvent.click(screen.getByRole('button', { name: 'Challenges', exact: true }))
  fireEvent.click(await screen.findByText('Visit five hawker centres'))
  fireEvent.click(screen.getByRole('button', { name: 'Join challenge' }))
  expect(await screen.findByText(/You have already joined this challenge/)).toBeTruthy()
})

test('abandon needs a distinct confirmation and keeping the trail sends nothing', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'active', completedStopIds: ['stop-1'] }] })
  render(<TrailsScreen />)
  fireEvent.click((await screen.findAllByRole('button', { name: /Tanjong Pagar classics/ }))[0])
  expect(screen.getByText('1 of 3 stops completed')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Abandon trail' }))
  fireEvent.click(screen.getByRole('button', { name: 'Keep trail' }))
  expect(advance).not.toHaveBeenCalled()
})


test('unavailable challenges still show definitions without fabricated progress or allowing joins', async () => {
  load.mockResolvedValue({ ...empty, unavailable: { challenges: 'Access denied.' } })
  render(<TrailsScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Challenges', exact: true }))
  fireEvent.click(await screen.findByText('Visit five hawker centres'))
  expect(await screen.findByText(/Access denied/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Join challenge' }).hasAttribute('disabled')).toBe(true)
  expect(screen.queryByRole('progressbar')).toBeNull()
  expect(screen.queryByText(/0 of 5/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  expect(await screen.findByText(/No badges earned yet/)).toBeTruthy()
})

test('failed trail reads do not hide badges or allow starting a trail', async () => {
  load.mockResolvedValue({ ...empty, badgeIds: ['badge-five-visits'], unavailable: { trails: 'Access denied.' } })
  render(<TrailsScreen />)
  expect(await screen.findByText(/Access denied/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Tanjong Pagar classics/ }))
  expect(screen.getByRole('button', { name: 'Start trail' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Close trail details' }))
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  expect(screen.getByText('Five Centres')).toBeTruthy()
  expect(screen.getByText('Earned')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  expect(screen.getByText(/trail history could not be loaded/)).toBeTruthy()
  expect(screen.queryByText(/No trail history yet/)).toBeNull()
})

test('switching views preserves filters and groups history by status', async () => {
  load.mockResolvedValue({ ...empty, trails: [
    { trailId: 'trail-classics', status: 'completed', completedStopIds: ['stop-1', 'stop-2', 'stop-3'] },
    { trailId: 'trail-heritage-walk', status: 'abandoned', completedStopIds: [] },
  ] })
  render(<TrailsScreen />)
  await screen.findByText('Tanjong Pagar classics')
  fireEvent.click(screen.getByRole('button', { name: 'East', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  expect(screen.getByRole('heading', { name: 'Completed 1' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Abandoned 1' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Explore', exact: true }))
  expect(screen.getByRole('button', { name: 'East', exact: true }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText('Tanjong Pagar classics')).toBeNull()
})


test('the route marks the actual checked in stop when stops are completed out of order', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'active', completedStopIds: ['stop-2'] }] })
  render(<TrailsScreen />)
  const [row] = await screen.findAllByRole('button', { name: /Tanjong Pagar classics/ })
  fireEvent.click(row)
  const stops = within(screen.getByRole('dialog')).getAllByRole('listitem')
  expect(stops[0].classList.contains('is-done')).toBe(false)
  expect(stops[1].classList.contains('is-done')).toBe(true)
  expect(stops[2].classList.contains('is-done')).toBe(false)
})


test('default order never prompts for location and a failed request preserves it', async () => {
  const { container } = render(<TrailsScreen />)
  await screen.findByText('Tanjong Pagar classics')
  expect(locate).not.toHaveBeenCalled()
  expect(container.querySelector('.trails-list .trails-row-title')?.textContent).toBe('Tanjong Pagar classics')
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  expect(await screen.findByText(/Location is unavailable/)).toBeTruthy()
  expect(container.querySelector('.trails-list .trails-row-title')?.textContent).toBe('Tanjong Pagar classics')
})

test('granted location sorts by the nearest first stop and revocation restores default order', async () => {
  permission.state = 'granted'
  locate.mockResolvedValue({ latitude: 1.346176586042716, longitude: 103.6821610515534 })
  const { container } = render(<TrailsScreen />)
  await screen.findByText('Nearest first stop')
  expect(container.querySelector('.trails-list .trails-row-title')?.textContent).toBe('NTU CCDS lab demo')
  permission.state = 'denied'
  permission.dispatchEvent(new Event('change'))
  await screen.findByText('Default order')
  expect(container.querySelector('.trails-list .trails-row-title')?.textContent).toBe('Tanjong Pagar classics')
})

test('the NTU mock trail has its own location and can check in through the trusted action', async () => {
  advance.mockResolvedValue({ ok: true, result: { progressId: 'trail-ntu-ccds-demo', completed: true, rewardGranted: { kind: 'none' }, stopPointsGranted: 10 } })
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-ntu-ccds-demo', status: 'active', completedStopIds: [] }] })
  Object.assign(navigator, { geolocation: { getCurrentPosition: (success: PositionCallback) => success({ coords: { latitude: 1.346176586042716, longitude: 103.6821610515534 } } as GeolocationPosition) } })
  render(<TrailsScreen />)
  fireEvent.click((await screen.findAllByRole('button', { name: /NTU CCDS lab demo/ }))[0])
  expect(screen.getByText(/Mock presentation trail/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Check in at stop 1' }))
  expect(await screen.findByText(/You earned 10 Hawker Points/)).toBeTruthy()
  expect(advance.mock.calls[0][0]).toEqual({ kind: 'stop_checkin', trailId: 'trail-ntu-ccds-demo', stopId: 'stop-1', withinRadius: true })
})


test('each subtab has its own compact banner without the old shared heading', async () => {
  render(<TrailsScreen />)
  await screen.findByText('Tanjong Pagar classics')
  expect(screen.queryByRole('heading', { name: 'Hawker Trails' })).toBeNull()
  for (const [view, title] of [
    ['Explore', 'A new trail awaits.'],
    ['Challenges', 'Small quests. Big shiok.'],
    ['Badges', 'Make every visit count.'],
    ['History', 'Look how far you’ve come.'],
  ]) {
    fireEvent.click(screen.getByRole('button', { name: view, exact: true }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
  }
})

test('trail details overlay preserves the list, filters and focus, and supports Escape dismissal', async () => {
  const { container } = render(<TrailsScreen />)
  await screen.findByText('Tanjong Pagar classics')
  fireEvent.click(screen.getByRole('button', { name: 'East', exact: true }))
  const card = screen.getByRole('button', { name: /East side heritage walk/ })
  card.focus()
  fireEvent.click(card)
  const dialog = screen.getByRole('dialog', { name: 'East side heritage walk' })
  expect(container.querySelector('.trails-list')).toBeTruthy()
  expect(document.body.style.overflow).toBe('hidden')
  expect(within(dialog).getByText('Points to earn')).toBeTruthy()
  expect(within(dialog).getByText('Points to earn').parentElement?.textContent).not.toContain('simulated')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(card)
  expect(document.body.style.overflow).toBe('')
  expect(screen.getByRole('button', { name: 'East', exact: true }).getAttribute('aria-pressed')).toBe('true')
})

test('the modal cannot close while a trusted action is pending', async () => {
  let finish!: (value: unknown) => void
  advance.mockImplementation(() => new Promise(resolve => { finish = resolve }))
  render(<TrailsScreen />)
  fireEvent.click(await screen.findByRole('button', { name: /Tanjong Pagar classics/ }))
  const dialog = screen.getByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Start trail' }))
  expect(within(dialog).getByRole('button', { name: 'Close trail details' }).hasAttribute('disabled')).toBe(true)
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(screen.getByRole('dialog')).toBe(dialog)
  finish({ ok: false, error: { kind: 'internal', message: 'Retry the action.' } })
  await within(dialog).findByText(/Retry the action/)
  expect(dialog.querySelector('.trails-confetti')).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close trail details' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})


test('trail actions show pending spinners, confirmed confetti and the persisted lifecycle state', async () => {
  let stored: TrailsProgress = { ...empty }
  let finish!: () => void
  load.mockImplementation(async () => stored)
  advance.mockImplementation((event: { kind: string; trailId: string; to?: 'active' | 'paused' | 'abandoned' }) => new Promise(resolve => {
    finish = () => {
      stored = { ...empty, trails: [{ trailId: event.trailId, status: event.to ?? 'active', completedStopIds: [] }] }
      resolve({ ok: true, result: { progressId: event.trailId, completed: false, rewardGranted: { kind: 'none' } } })
    }
  }))
  render(<TrailsScreen />)
  fireEvent.click(await screen.findByRole('button', { name: /Tanjong Pagar classics/ }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getAllByText(/Check in within 500 m/)).toHaveLength(1)
  expect(within(dialog).queryByText(/Thumbnails are generated illustrations/)).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Start trail' }))
  expect(within(dialog).getByRole('button', { name: 'Starting…' }).getAttribute('aria-busy')).toBe('true')
  expect(dialog.querySelector('.trails-button-spinner')).toBeTruthy()
  expect(dialog.querySelector('.trails-confetti')).toBeNull()
  finish()
  await within(dialog).findByRole('button', { name: 'Pause trail' })
  expect(dialog.querySelector('.trails-confetti')).toBeTruthy()
  expect(within(dialog).getByText(/Trail ongoing/).classList.contains('is-active')).toBe(true)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Pause trail' }))
  expect(within(dialog).getByRole('button', { name: 'Pausing…' }).getAttribute('aria-busy')).toBe('true')
  finish()
  await within(dialog).findByRole('button', { name: 'Resume trail' })
  expect(within(dialog).getByText(/Trail paused. Resume/).classList.contains('is-paused')).toBe(true)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Resume trail' }))
  expect(within(dialog).getByRole('button', { name: 'Resuming…' }).getAttribute('aria-busy')).toBe('true')
  finish()
  await within(dialog).findByRole('button', { name: 'Pause trail' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abandon trail' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, abandon trail' }))
  expect(within(dialog).getByRole('button', { name: 'Abandoning…' }).getAttribute('aria-busy')).toBe('true')
  finish()
  await within(dialog).findByRole('button', { name: 'Start trail' })
  expect(advance.mock.calls.map(([event]) => event.kind === 'trail_transition' ? event.to : event.kind)).toEqual(['trail_start', 'paused', 'active', 'abandoned'])
})

test('the home challenge entry selects the existing Challenges view', async () => {
  render(<TrailsScreen initialView="Challenges" />)
  expect(screen.getByRole('button', { name: 'Challenges', exact: true }).getAttribute('aria-current')).toBe('page')
  expect(await screen.findByText('Small quests. Big shiok.')).toBeTruthy()
})


test('badge collection includes former Rewards badges and counts only persisted earned badges', async () => {
  load.mockResolvedValue({ ...empty, badgeIds: ['b_kopi', 'badge-five-visits', 'legacy-special'] })
  render(<TrailsScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  const collection = await screen.findByRole('list', { name: 'Badge collection' })
  expect(within(collection).getAllByRole('listitem')).toHaveLength(8)
  const kopi = within(collection).getByText('Kopi Connoisseur').closest('li')!
  expect(within(kopi).getByText('Earned')).toBeTruthy()
  expect(kopi.querySelector('svg')).toBeTruthy()
  expect(within(collection).getByText('First Bite').closest('li')!.textContent).toContain('Locked')
  expect(within(collection).getByText('legacy-special').closest('li')!.textContent).toContain('Earned')
  const progress = screen.getByRole('progressbar', { name: 'Badge collection progress' })
  expect(progress.getAttribute('value')).toBe('3')
  expect(progress.getAttribute('max')).toBe('8')
})

test('unavailable badge data does not display a fabricated collection count', async () => {
  load.mockResolvedValue({ ...empty, unavailable: { badges: 'Access denied.' } })
  render(<TrailsScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  expect(await screen.findByText(/Your badges could not be loaded/)).toBeTruthy()
  expect(screen.queryByRole('progressbar', { name: 'Badge collection progress' })).toBeNull()
  expect(screen.queryByRole('list', { name: 'Badge collection' })).toBeNull()
})
