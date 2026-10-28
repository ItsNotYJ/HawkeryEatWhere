// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { TrailsProgress } from '../src/features/trails/trailsService'

// Progress reads and commits are replaced. Pure rules and the seed stay real.
const load = vi.fn<() => Promise<TrailsProgress>>()
const advance = vi.fn()
const getStreak = vi.fn()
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
})
afterEach(cleanup)

test('filters combine, show a no results message and clear back to every trail', async () => {
  render(<TrailsScreen />)
  expect(await screen.findByText('Tanjong Pagar classics')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Area'), { target: { value: 'East' } })
  expect(screen.queryByText('Tanjong Pagar classics')).toBeNull()
  fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'Easy' } })
  expect(screen.getByText(/No trails match these filters/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.getByText('Tanjong Pagar classics')).toBeTruthy()
})

test('empty progress shows empty states and no fabricated badge or streak', async () => {
  render(<TrailsScreen />)
  expect(await screen.findByText(/No badges earned yet/)).toBeTruthy()
  expect(await screen.findByText(/No active dining streak/)).toBeTruthy()
  expect(screen.getAllByText('None')).toHaveLength(4)
})

test('a failed read shows an error with retry and never the old value', async () => {
  load.mockRejectedValueOnce(new Error('offline'))
  getStreak.mockRejectedValueOnce(new Error('offline'))
  render(<TrailsScreen />)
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
  fireEvent.click(screen.getByRole('button', { name: 'All trails' }))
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
