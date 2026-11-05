// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Timestamp } from 'firebase/firestore'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SearchScreen from '../src/features/search/SearchScreen'
import { resetDeviceLocationSession } from '../src/features/search/locationSession'

const mocks = vi.hoisted(() => ({ list: vi.fn(), remove: vi.fn(), user: { uid: 'owner' } }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: mocks.user } }))
vi.mock('../src/features/favourites/favouriteService', () => ({ listFavourites: mocks.list, removeFavourite: mocks.remove, addFavourite: vi.fn() }))
vi.mock('../src/features/search/CentreMap', () => ({ default: () => null }))
vi.mock('../src/lib/centreData/goWhere', async original => ({ ...(await original<typeof import('../src/lib/centreData/goWhere')>()), loadGoWhere: async () => [] }))
beforeEach(() => {
  vi.resetAllMocks()
  resetDeviceLocationSession()
  mocks.list.mockResolvedValue([{ centreId: 'nea_2', savedAt: Timestamp.fromMillis(1) }])
})
afterEach(cleanup)

test('quick unfavourite waits for persistence, disables repeats and refreshes the saved panel', async () => {
  let finish!: () => void
  mocks.remove.mockReturnValue(new Promise<void>(resolve => { finish = resolve }))
  render(<SearchScreen initialSaved />)
  const remove = await screen.findByRole('button', { name: 'Unfavourite Maxwell Food Centre' })
  fireEvent.click(remove)
  expect(remove.hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('button', { name: 'View Details for Maxwell Food Centre' })).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  mocks.list.mockResolvedValue([])
  await act(async () => finish())
  expect(await screen.findByText('No locations saved yet.')).toBeTruthy()
  expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(mocks.user, 'nea_2')
})

test('a failed quick unfavourite keeps the location and allows retry', async () => {
  mocks.remove.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
  render(<SearchScreen initialSaved />)
  fireEvent.click(await screen.findByRole('button', { name: 'Unfavourite Maxwell Food Centre' }))
  expect((await screen.findByRole('alert')).textContent).toContain('could not be removed')
  const remove = screen.getByRole('button', { name: 'Unfavourite Maxwell Food Centre' })
  await waitFor(() => expect(remove.hasAttribute('disabled')).toBe(false))
  mocks.list.mockResolvedValue([])
  fireEvent.click(remove)
  expect(await screen.findByText('No locations saved yet.')).toBeTruthy()
})
