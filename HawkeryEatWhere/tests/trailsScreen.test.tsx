// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CHALLENGES } from '../src/features/trails/challengeSeed'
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

const empty: TrailsProgress = { trails: [], challenges: [], badgeIds: [], challengeDefinitions: CHALLENGES.slice(0, 3) }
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
  fireEvent.click(screen.getByRole('button', { name: 'Trail filters' }))
  fireEvent.click(screen.getByRole('button', { name: 'East', exact: true }))
  expect(screen.queryByText('Tanjong Pagar classics')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Easy', exact: true }))
  fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'Classic dishes' } })
  expect(screen.getByText(/No trails match these filters/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.getByText('Tanjong Pagar classics')).toBeTruthy()
})

test('empty progress shows empty states and no fabricated badge or streak', async () => {
  render(<TrailsScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  expect(await screen.findByText('0 of 7 collected')).toBeTruthy()
  expect(screen.queryByText(/No badges earned yet/)).toBeNull()
  expect(await screen.findByText(/No active dining streak/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  fireEvent.click(screen.getByRole('heading', { name: 'Trail History', exact: true }).closest('summary')!)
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
  expect(await screen.findByText('0 of 7 collected')).toBeTruthy()
  expect(screen.queryByText(/No badges earned yet/)).toBeNull()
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
  fireEvent.click(within(screen.getByText('Visit five hawker centres').closest('details')!).getByRole('button', { name: 'Join challenge' }))
  expect(await screen.findByText(/You have already joined this challenge/)).toBeTruthy()
})

test('abandon needs a distinct confirmation and keeping the trail sends nothing', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'active', completedStopIds: ['stop-1'] }] })
  render(<TrailsScreen />)
  fireEvent.click(within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /Tanjong Pagar classics/ }))
  expect(screen.getByText('1 of 3 stops completed')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Abandon trail' }))
  fireEvent.click(screen.getByRole('button', { name: 'Keep trail' }))
  expect(advance).not.toHaveBeenCalled()
})


test('unavailable challenges show an error without fabricated catalogue entries or join actions', async () => {
  load.mockResolvedValue({ ...empty, unavailable: { challenges: 'Access denied.' } })
  render(<TrailsScreen initialView="Challenges" />)
  expect(await screen.findByText(/Access denied/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Join challenge' })).toBeNull()
  expect(screen.queryByRole('progressbar')).toBeNull()
  expect(screen.queryByText(/0 of 5/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Badges', exact: true }))
  expect(await screen.findByText('0 of 7 collected')).toBeTruthy()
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
  fireEvent.click(screen.getByRole('button', { name: 'Trail filters' }))
  fireEvent.click(screen.getByRole('button', { name: 'East', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  fireEvent.click(screen.getByRole('heading', { name: 'Trail History', exact: true }).closest('summary')!)
  expect(screen.getByRole('heading', { name: 'Completed 1' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Abandoned 1' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Explore', exact: true }))
  expect(screen.getByRole('button', { name: 'East', exact: true }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText('Tanjong Pagar classics')).toBeNull()
})


test('the route marks the actual checked in stop when stops are completed out of order', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'active', completedStopIds: ['stop-2'] }] })
  render(<TrailsScreen />)
  const row = within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /Tanjong Pagar classics/ })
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
  await screen.findByText('Sorted by Nearest trail stop')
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
  fireEvent.click(within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /NTU CCDS lab demo/ }))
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
  fireEvent.click(screen.getByRole('button', { name: 'Trail filters' }))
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

test('History keeps two independently collapsible archives without duplicating active cards', async () => {
  load.mockResolvedValue({ ...empty, trails: [
    { trailId: 'trail-classics', status: 'completed', completedStopIds: ['stop-1', 'stop-2', 'stop-3'] },
    { trailId: 'trail-heritage-walk', status: 'paused', completedStopIds: [] },
  ], challenges: [{ challengeId: 'challenge-five-visits', status: 'active', progress: 2 }] })
  const { container } = render(<TrailsScreen />)
  await screen.findAllByText('Tanjong Pagar classics')
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  expect(screen.queryByRole('region', { name: 'Your active trail' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Your active challenges' })).toBeNull()
  expect(screen.queryByText('Visit five hawker centres')).toBeNull()
  expect(screen.queryByText('East side heritage walk')).toBeNull()
  const archives = [...container.querySelectorAll<HTMLDetailsElement>('.trails-history-container')]
  expect(archives.map(archive => archive.open)).toEqual([false, false])
  expect([...container.querySelectorAll<HTMLDetailsElement>('.trails-history-group')].every(group => !group.open)).toBe(true)
  fireEvent.click(archives[0].querySelector('summary')!)
  fireEvent.click(archives[1].querySelector('summary')!)
  expect(archives.every(archive => archive.open)).toBe(true)
  expect(screen.queryByRole('heading', { name: /^Active / })).toBeNull()
  fireEvent.click(archives[0].querySelector('summary')!)
  expect(archives[0].open).toBe(false)
  expect(archives[1].open).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Challenges', exact: true }))
  expect(within(screen.getByRole('region', { name: 'Your active challenges' })).getByText('Visit five hawker centres')).toBeTruthy()
})


test('Challenges shows only available quests while History retains completed and expired definitions', async () => {
  load.mockResolvedValue({ ...empty, challenges: [{ challengeId: 'challenge-weekend-feast', status: 'completed', progress: 3 }] })
  render(<TrailsScreen initialView="Challenges" />)
  await screen.findByText('Visit five hawker centres')
  expect(screen.queryByText('Make three simulated purchases')).toBeNull()
  expect(screen.queryByText('Make five simulated purchases in September')).toBeNull()
  expect(screen.queryByRole('group', { name: 'Challenge status' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  const archive = screen.getByRole('heading', { name: 'Challenge History', exact: true }).closest('details')!
  fireEvent.click(archive.querySelector('summary')!)
  fireEvent.click(within(archive).getByRole('heading', { name: 'Completed 1' }).closest('summary')!)
  expect(within(archive).getByText('Make three simulated purchases')).toBeTruthy()
  fireEvent.click(within(archive).getByRole('heading', { name: 'Expired 1' }).closest('summary')!)
  expect(within(archive).getByText('Make five simulated purchases in September')).toBeTruthy()
})


test('joining moves the quest into Active without the removed success prompts', async () => {
  load.mockResolvedValueOnce(empty).mockResolvedValue({ ...empty, challenges: [
    { challengeId: 'challenge-five-visits', status: 'joined', progress: 0 },
  ] })
  advance.mockResolvedValue({ ok: true, result: { completed: false, rewardGranted: { kind: 'none' } } })
  render(<TrailsScreen initialView="Challenges" />)
  await screen.findByText('Visit five hawker centres')
  fireEvent.click(screen.getByText('Visit five hawker centres'))
  fireEvent.click(within(screen.getByText('Visit five hawker centres').closest('details')!).getByRole('button', { name: 'Join challenge' }))
  expect(await screen.findByRole('button', { name: 'Leave challenge' })).toBeTruthy()
  expect(screen.queryByText(/Challenge joined/)).toBeNull()
  expect(screen.queryByText('You have joined this challenge.')).toBeNull()
  expect(screen.getByRole('button', { name: 'Challenges', exact: true }).getAttribute('aria-current')).toBe('page')
})

test('all filters start collapsed and preserve selections after closing', async () => {
  const { container } = render(<TrailsScreen />)
  await screen.findByText('Tanjong Pagar classics')
  const toggle = screen.getByRole('button', { name: 'Trail filters' })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(container.querySelector('.trails-filter-reveal')?.hasAttribute('inert')).toBe(true)
  fireEvent.click(toggle)
  expect(screen.getByRole('group', { name: 'Region' })).toBeTruthy()
  expect(screen.getByRole('group', { name: 'Difficulty' })).toBeTruthy()
  expect(screen.getByRole('combobox', { name: 'Theme' })).toBeTruthy()
  expect(screen.getByRole('combobox', { name: 'Distance' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'East', exact: true }))
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(toggle.getAttribute('data-active')).toBe('true')
  expect(screen.queryByText('Tanjong Pagar classics')).toBeNull()
  fireEvent.click(toggle)
  expect(screen.getByRole('button', { name: 'East', exact: true }).getAttribute('aria-pressed')).toBe('true')
})

test('refresh keeps its text and sorting label while showing a pending spinner', async () => {
  permission.state = 'granted'
  locate.mockResolvedValueOnce({ latitude: 1.34, longitude: 103.68 })
  render(<TrailsScreen />)
  await screen.findByText('Sorted by Nearest trail stop')
  let finish!: (location: null) => void
  locate.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const refresh = screen.getByRole('button', { name: 'Refresh location' })
  fireEvent.click(refresh)
  expect(refresh.getAttribute('aria-busy')).toBe('true')
  expect(refresh.querySelector('.trails-button-spinner')).toBeTruthy()
  expect(screen.getByText('Sorted by Nearest trail stop')).toBeTruthy()
  finish(null)
  await screen.findByText(/Location is unavailable/)
  expect(screen.getByRole('button', { name: 'Use my location' }).getAttribute('aria-busy')).toBe('false')
})

test('join, leave and rejoin show pending spinners and move between available, active and history', async () => {
  let stored: TrailsProgress = { ...empty, challenges: [] }
  let finish!: () => void
  load.mockImplementation(async () => stored)
  advance.mockImplementation((event: { kind: string; challengeId: string }) => new Promise(resolve => {
    finish = () => {
      stored = { ...empty, challenges: [{ challengeId: event.challengeId, progress: 2,
        status: event.kind === 'challenge_leave' ? 'abandoned' : 'joined' }] }
      resolve({ ok: true, result: { completed: false, rewardGranted: { kind: 'none' } } })
    }
  }))
  render(<TrailsScreen initialView="Challenges" />)
  await screen.findByText('Visit five hawker centres')
  fireEvent.click(screen.getByText('Visit five hawker centres'))
  const card = screen.getByText('Visit five hawker centres').closest('details')!
  fireEvent.click(within(card).getByRole('button', { name: 'Join challenge' }))
  const joining = within(card).getByRole('button', { name: 'Joining…' })
  expect(joining.getAttribute('aria-busy')).toBe('true')
  expect(joining.hasAttribute('disabled')).toBe(true)
  expect(joining.querySelector('.trails-button-spinner')).toBeTruthy()
  finish()
  fireEvent.click(await screen.findByRole('button', { name: 'Leave challenge' }))
  const leaving = screen.getByRole('button', { name: 'Leaving…' })
  expect(leaving.getAttribute('aria-busy')).toBe('true')
  expect(leaving.hasAttribute('disabled')).toBe(true)
  expect(leaving.querySelector('.trails-button-spinner')).toBeTruthy()
  finish()
  await screen.findByRole('button', { name: 'Rejoin challenge' })
  expect(screen.getByRole('button', { name: 'Challenges', exact: true }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByText('2 of 5 centres visited')).toBeTruthy()
  expect(screen.queryByText(/Challenge joined/)).toBeNull()
  expect(screen.queryByText('You have joined this challenge.')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  const historyElement = screen.getByRole('heading', { name: 'Challenge History', exact: true }).closest('details')!
  fireEvent.click(historyElement.querySelector('summary')!)
  const history = historyElement
  expect(within(history).getByRole('heading', { name: 'Abandoned 1' })).toBeTruthy()
  fireEvent.click(within(history).getByRole('heading', { name: 'Abandoned 1' }).closest('summary')!)
  fireEvent.click(within(history).getByText('Visit five hawker centres'))
  fireEvent.click(within(history).getByRole('button', { name: 'Rejoin challenge' }))
  expect(within(history).getByRole('button', { name: 'Joining…' }).querySelector('.trails-button-spinner')).toBeTruthy()
  finish()
  await within(await screen.findByRole('region', { name: 'Your active challenges' })).findByRole('button', { name: 'Leave challenge' })
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  const updatedHistory = screen.getByRole('heading', { name: 'Challenge History', exact: true }).closest('details')!
  fireEvent.click(updatedHistory.querySelector('summary')!)
  expect(within(updatedHistory).getByRole('heading', { name: 'Abandoned 0' })).toBeTruthy()
  expect(advance.mock.calls.map(([event]) => event.kind)).toEqual(['challenge_join', 'challenge_leave', 'challenge_join'])
})

test('leaving failures keep the challenge active and reuse the request ID on retry', async () => {
  const stored: TrailsProgress = { ...empty, challenges: [{ challengeId: 'challenge-five-visits', status: 'active', progress: 1 }] }
  load.mockResolvedValue(stored)
  advance.mockResolvedValueOnce({ ok: false, error: { kind: 'internal', message: 'Please retry leaving.' } })
    .mockResolvedValueOnce({ ok: true, result: { completed: false, rewardGranted: { kind: 'none' } } })
  render(<TrailsScreen initialView="Challenges" />)
  await screen.findByText('Make three simulated purchases')
  fireEvent.click(await screen.findByText('Visit five hawker centres'))
  fireEvent.click(screen.getByRole('button', { name: 'Leave challenge' }))
  expect(await screen.findByText(/Please retry leaving/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Challenges', exact: true }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByText('1 of 5 centres visited')).toBeTruthy()
  load.mockResolvedValue({ ...empty, challenges: [{ challengeId: 'challenge-five-visits', status: 'abandoned', progress: 1 }] })
  fireEvent.click(screen.getByRole('button', { name: 'Leave challenge' }))
  await screen.findByRole('button', { name: 'Rejoin challenge' })
  expect(advance.mock.calls[0][1]).toBe(advance.mock.calls[1][1])
})

test('available challenges use the requested empty message when everything is joined', async () => {
  load.mockResolvedValue({ ...empty, challenges: [
    { challengeId: 'challenge-five-visits', status: 'joined', progress: 0 },
    { challengeId: 'challenge-weekend-feast', status: 'completed', progress: 3 },
  ] })
  render(<TrailsScreen initialView="Challenges" />)
  await screen.findByText('No new challenges this month! Look forward to more coming soon!')
  expect(screen.getByText('No new challenges this month! Look forward to more coming soon!')).toBeTruthy()
})

test('quest details show unique reward and expiry alongside a relevant description and task list', async () => {
  render(<TrailsScreen initialView="Challenges" />)
  await screen.findByText('Visit five hawker centres')
  fireEvent.click(screen.getByText('Visit five hawker centres'))
  const card = within(screen.getByText('Visit five hawker centres').closest('details')!)
  expect(card.getAllByText(/^Ends /)).toHaveLength(1)
  expect(card.getAllByText('Five Centres badge')).toHaveLength(1)
  expect(card.getByText(/Discover a new favourite dish/)).toBeTruthy()
  const tasks = card.getByRole('region', { name: 'Tasks to complete' })
  expect(within(tasks).getAllByRole('listitem')).toHaveLength(2)
  expect(within(tasks).getByText(/five different hawker centres after joining/)).toBeTruthy()
})

test('trail and challenge history load independently and expired abandoned challenges remain visible without a rejoin', async () => {
  load.mockResolvedValue({ ...empty, unavailable: { trails: 'Trail access denied.' }, challenges: [
    { challengeId: 'challenge-september-sprint', status: 'abandoned', progress: 2 },
  ] })
  render(<TrailsScreen />)
  await screen.findByText(/Trail access denied/)
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  const history = screen.getByRole('heading', { name: 'Challenge History', exact: true }).closest('details')!
  fireEvent.click(history.querySelector('summary')!)
  expect(within(history).getByRole('heading', { name: 'Abandoned 1' })).toBeTruthy()
  fireEvent.click(within(history).getByRole('heading', { name: 'Abandoned 1' }).closest('summary')!)
  fireEvent.click(within(history).getByText('Make five simulated purchases in September'))
  expect(within(history).queryByRole('button', { name: 'Rejoin challenge' })).toBeNull()
  expect(within(history).queryByRole('button', { name: 'Leave challenge' })).toBeNull()
})

test('the demo catalogue shows new available quests and excludes active, completed and expired cards', async () => {
  load.mockResolvedValue({ ...empty, challengeDefinitions: CHALLENGES, challenges: [
    { challengeId: 'challenge-five-visits', status: 'active', progress: 2 },
    { challengeId: 'challenge-weekend-feast', status: 'completed', progress: 3 },
  ] })
  render(<TrailsScreen initialView="Challenges" />)
  expect(await screen.findAllByText('Demo quest')).toHaveLength(6)
  expect(screen.getByText('6 to join')).toBeTruthy()
  expect(screen.getByText('Visit five hawker centres')).toBeTruthy()
  expect(screen.queryByText('Make three simulated purchases')).toBeNull()
  expect(screen.queryByText('Make five simulated purchases in September')).toBeNull()
  for (const card of screen.getAllByText('Demo quest')) expect(card.closest('details')!.querySelector('.trails-badge-art')).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Challenge status' })).toBeNull()
})

test('active and paused trails appear once in Explore and stay out of the next trail count', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'paused', completedStopIds: ['stop-1'] }] })
  render(<TrailsScreen />)
  await screen.findByRole('region', { name: 'Your current trail' })
  expect(screen.getAllByRole('button', { name: /Tanjong Pagar classics/ })).toHaveLength(1)
  const current = screen.getByRole('region', { name: 'Your current trail' })
  expect(within(current).getByRole('button', { name: /Tanjong Pagar classics/ })).toBeTruthy()
  const catalogue = screen.getByRole('region', { name: 'Find your next trail' })
  expect(within(catalogue).queryByText('Tanjong Pagar classics')).toBeNull()
  expect(within(catalogue).getByText('20 trails')).toBeTruthy()
})

test('only the next unfinished checkpoint has a top check in button, advancing after each stored success', async () => {
  const { TRAILS } = await import('../src/features/trails/trailSeed')
  const trail = TRAILS.find(item => item.id === 'trail-classics')!
  let stored: TrailsProgress = { ...empty, trails: [{ trailId: trail.id, status: 'active', completedStopIds: [] }] }
  load.mockImplementation(async () => stored)
  let locateStop!: () => void
  const getCurrentPosition = vi.fn((success: PositionCallback) => {
    const point = trail.stops[stored.trails[0].completedStopIds.length].location
    locateStop = () => success({ coords: { latitude: point.latitude, longitude: point.longitude } } as GeolocationPosition)
  })
  Object.assign(navigator, { geolocation: { getCurrentPosition } })
  let finish!: () => void
  advance.mockImplementation((event: { stopId: string }) => new Promise(resolve => {
    finish = () => {
      const done = [...stored.trails[0].completedStopIds, event.stopId]
      stored = { ...empty, trails: [{ trailId: trail.id, status: done.length === 3 ? 'completed' : 'active', completedStopIds: done }] }
      resolve({ ok: true, result: { completed: done.length === 3, rewardGranted: { kind: 'none' } } })
    }
  }))
  render(<TrailsScreen />)
  fireEvent.click(within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /Tanjong Pagar classics/ }))
  const dialog = screen.getByRole('dialog')
  const actions = within(dialog).getByRole('region', { name: 'Trail progress and actions' })
  expect(dialog.querySelector('.trails-stops button')).toBeNull()
  for (let index = 0; index < 3; index++) {
    const button = await within(actions).findByRole('button', { name: `Check in at stop ${index + 1}` })
    expect(actions.querySelector('.trails-action-buttons button')).toBe(button)
    expect(button.getAttribute('data-stop')).toBe(String(index + 1))
    expect(within(dialog).getAllByRole('button', { name: /Check in at stop/ })).toHaveLength(1)
    fireEvent.click(button)
    const locating = within(actions).getByRole('button', { name: 'Finding your location…' })
    expect(locating.getAttribute('aria-busy')).toBe('true')
    expect(locating.querySelector('.trails-button-spinner')).toBeTruthy()
    expect(locating.hasAttribute('disabled')).toBe(true)
    locateStop()
    const committing = await within(actions).findByRole('button', { name: 'Checking in…' })
    expect(committing.hasAttribute('disabled')).toBe(true)
    expect(advance.mock.calls[index][0]).toEqual({ kind: 'stop_checkin', trailId: trail.id, stopId: `stop-${index + 1}`, withinRadius: true })
    finish()
    await within(actions).findByText(`${index + 1} of 3 stops completed`)
    const row = dialog.querySelectorAll('.trails-stop')[index]
    expect(row.classList.contains('is-done')).toBe(true)
    expect(row.textContent).toContain('Completed')
  }
  expect(within(dialog).queryByRole('button', { name: /Check in at stop/ })).toBeNull()
  expect(within(dialog).queryByRole('button', { name: 'Pause trail' })).toBeNull()
  expect(getCurrentPosition).toHaveBeenCalledTimes(3)
})

test('paused and expired trails hide check in, and legacy out of order completions select the first gap', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'paused', completedStopIds: ['stop-2'] }] })
  const first = render(<TrailsScreen />)
  fireEvent.click(within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /Tanjong Pagar classics/ }))
  expect(screen.queryByRole('button', { name: /Check in at stop/ })).toBeNull()
  first.unmount()
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'active', completedStopIds: ['stop-2'] }] })
  const active = render(<TrailsScreen />)
  fireEvent.click(within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /Tanjong Pagar classics/ }))
  expect(screen.getByRole('button', { name: 'Check in at stop 1' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Check in at stop 2' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Check in at stop 3' })).toBeNull()
  active.unmount()
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-summer-sampler', status: 'active', completedStopIds: [] }] })
  render(<TrailsScreen />)
  fireEvent.click(await screen.findByRole('button', { name: /Summer sampler/ }))
  expect(screen.queryByRole('button', { name: /Check in at stop/ })).toBeNull()
})

test('outside radius check ins preserve the next stop without committing progress', async () => {
  load.mockResolvedValue({ ...empty, trails: [{ trailId: 'trail-classics', status: 'active', completedStopIds: [] }] })
  Object.assign(navigator, { geolocation: { getCurrentPosition: (success: PositionCallback) => success({ coords: { latitude: 0, longitude: 0 } } as GeolocationPosition) } })
  render(<TrailsScreen />)
  fireEvent.click(within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /Tanjong Pagar classics/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Check in at stop 1' }))
  expect(await screen.findByText(/You are outside the permitted distance/)).toBeTruthy()
  expect(advance).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Check in at stop 1' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Check in at stop 2' })).toBeNull()
})


test('a rejected trusted check in leaves the same checkpoint available and uncompleted', async () => {
  const { TRAILS } = await import('../src/features/trails/trailSeed')
  const point = TRAILS[0].stops[0].location
  load.mockResolvedValue({ ...empty, trails: [{ trailId: TRAILS[0].id, status: 'active', completedStopIds: [] }] })
  advance.mockResolvedValue({ ok: false, error: { kind: 'validation', message: 'Check in could not be saved.' } })
  Object.assign(navigator, { geolocation: { getCurrentPosition: (success: PositionCallback) => success({ coords: { latitude: point.latitude, longitude: point.longitude } } as GeolocationPosition) } })
  render(<TrailsScreen />)
  fireEvent.click(within(await screen.findByRole('region', { name: 'Your current trail' })).getByRole('button', { name: /Tanjong Pagar classics/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Check in at stop 1' }))
  expect(await screen.findByText(/Check in could not be saved/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Check in at stop 1' }).hasAttribute('disabled')).toBe(false)
  expect(screen.queryByRole('button', { name: 'Check in at stop 2' })).toBeNull()
  expect(document.querySelector('.trails-stop.is-done')).toBeNull()
})

test('completed trails stay out of Explore and remain available through Trail History', async () => {
  load.mockResolvedValue({ ...empty, trails: [
    { trailId: 'trail-ntu-ccds-demo', status: 'completed', completedStopIds: ['stop-1'] },
    { trailId: 'trail-heritage-walk', status: 'active', completedStopIds: [] },
  ] })
  render(<TrailsScreen />)
  await screen.findByRole('region', { name: 'Your current trail' })
  expect(screen.queryByText('NTU CCDS lab demo')).toBeNull()
  expect(within(screen.getByRole('region', { name: 'Find your next trail' })).getByText('19 trails')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Trail filters' }))
  fireEvent.click(screen.getByRole('button', { name: 'West', exact: true }))
  expect(screen.queryByText('NTU CCDS lab demo')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'History', exact: true }))
  const archive = screen.getByRole('heading', { name: 'Trail History', exact: true }).closest('details')!
  fireEvent.click(archive.querySelector('summary')!)
  fireEvent.click(within(archive).getByRole('heading', { name: 'Completed 1' }).closest('summary')!)
  expect(within(archive).getByRole('button', { name: /NTU CCDS lab demo/ })).toBeTruthy()
})
