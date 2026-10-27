// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { stubCentreData } from '../src/lib/centreData/stub'
import { loadHomeFavourites } from '../src/features/home/homeFavouritesService'
import HomeFavourites from '../src/features/home/HomeFavourites'

const mocks = vi.hoisted(() => ({ saved: vi.fn(), discovery: vi.fn(), merchants: vi.fn(), remove: vi.fn(), add: vi.fn(), user: { uid: 'home-owner' } }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: mocks.user } }))
vi.mock('../src/features/favourites/favouriteService', () => ({ listFavourites: mocks.saved, removeFavourite: mocks.remove, addFavourite: mocks.add }))
vi.mock('../src/lib/centreData/provider', () => ({ getCentreData: () => ({ fetchDiscoveryData: mocks.discovery }) }))
vi.mock('../src/lib/centreData/goWhere', () => ({ loadGoWhere: mocks.merchants }))

beforeEach(async () => {
  vi.clearAllMocks()
  mocks.saved.mockResolvedValue([{ centreId: 'nea_2', savedAt: Timestamp.fromMillis(2) }, { centreId: 'nea_1', savedAt: Timestamp.fromMillis(1) }])
  mocks.discovery.mockResolvedValue(await stubCentreData.fetchDiscoveryData())
  mocks.merchants.mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

test('favourites reads the owner and needs no public dataset when nothing is saved', async () => {
  mocks.saved.mockResolvedValue([])
  expect(await loadHomeFavourites(mocks.user as User)).toEqual([])
  expect(mocks.saved).toHaveBeenCalledWith(mocks.user)
  expect(mocks.discovery).not.toHaveBeenCalled()
  expect(mocks.merchants).not.toHaveBeenCalled()
})

test('public data failure preserves saved identifiers with unavailable status', async () => {
  mocks.discovery.mockRejectedValue(new Error('Offline'))
  const rows = await loadHomeFavourites(mocks.user as User)
  expect(rows).toMatchObject([{ id: 'nea_2', centre: null, availability: 'unavailable' }, { id: 'nea_1', centre: null, availability: 'unavailable' }])
})

test('stale closure data never appears as current availability', async () => {
  const data = await stubCentreData.fetchDiscoveryData()
  mocks.discovery.mockResolvedValue({ ...data, closuresSource: { ...data.closuresSource, lastUpdatedAt: '2000-01-01T00:00:00Z' } })
  const rows = await loadHomeFavourites(mocks.user as User)
  expect(rows.every(row => row.centre && row.availability === 'unavailable')).toBe(true)
})

test('favourite cards open the saved centre and keep their random thumbnail during rerenders', async () => {
  const onCentre = vi.fn()
  const view = render(<HomeFavourites onViewAll={vi.fn()} />)
  const card = await screen.findByRole('button', { name: /Maxwell Food Centre/ })
  const thumbnail = card.querySelector('img')!.getAttribute('src')
  fireEvent.click(card)
  expect(screen.getByRole('dialog', { name: 'Centre details' })).toBeTruthy()
  expect(onCentre).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Back to results' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  view.rerender(<HomeFavourites onViewAll={vi.fn()} />)
  expect(card.querySelector('img')!.getAttribute('src')).toBe(thumbnail)
  expect(screen.queryByText(/Illustrative hawker photos/)).toBeNull()
})

test('favourites has separate empty and retrieval error states with retry', async () => {
  mocks.saved.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce([])
  render(<HomeFavourites onViewAll={vi.fn()} />)
  await screen.findByText('Your saved locations could not be loaded.')
  expect(screen.queryByText('Your next favourite is waiting.')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Reload favourites' }))
  await screen.findByText('Your next favourite is waiting.')
  expect(mocks.saved).toHaveBeenCalledTimes(2)
})

test('unmounting discards a pending favourites result', async () => {
  let finish!: (rows: []) => void
  mocks.saved.mockReturnValue(new Promise<[]>((resolve) => { finish = resolve }))
  const view = render(<HomeFavourites onViewAll={vi.fn()} />)
  view.unmount()
  finish([])
  await waitFor(() => expect(mocks.discovery).not.toHaveBeenCalled())
})

test('Home details can remove and restore a saved centre without leaving Home', async () => {
  mocks.remove.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(undefined)
  mocks.add.mockResolvedValue(undefined)
  render(<HomeFavourites onViewAll={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: /Maxwell Food Centre/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove from saved centres' }))
  await screen.findByText('Your saved centre could not be updated. Please retry.')
  expect(screen.getByRole('button', { name: 'Remove from saved centres' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Remove from saved centres' }))
  await screen.findByRole('button', { name: 'Save this centre' })
  expect(mocks.remove).toHaveBeenLastCalledWith(mocks.user, 'nea_2')
  fireEvent.click(screen.getByRole('button', { name: 'Save this centre' }))
  await screen.findByRole('button', { name: 'Remove from saved centres' })
  expect(mocks.add).toHaveBeenCalledWith(mocks.user, 'nea_2')
  fireEvent.click(screen.getByRole('button', { name: 'Back to results' }))
  expect(screen.getByRole('button', { name: /Maxwell Food Centre/ })).toBeTruthy()
})

test('directions to a closed Home favourite still require the closure warning', async () => {
  render(<HomeFavourites onViewAll={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: /Amoy Street Food Centre/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Directions' }))
  expect(screen.getByRole('heading', { name: /Amoy Street Food Centre is closed/ })).toBeTruthy()
  expect(screen.queryByText(/No open alternative/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('heading', { name: 'Amoy Street Food Centre' })).toBeTruthy()
})

test('Home cards use one simple upcoming closure line and a details hint', async () => {
  const { addDaysIso, todayIso } = await import('../src/lib/dates')
  const data = await stubCentreData.fetchDiscoveryData()
  const today = todayIso()
  const future = addDaysIso(today, 20)
  const later = addDaysIso(today, 30)
  const closure = { name: 'Maxwell', address: '', postalCode: null, hasUnconfirmedDates: false, periods: [
    { id: 'later', startDate: later, endDate: later, reason: 'cleaning' as const, remarks: null },
    { id: 'next', startDate: future, endDate: future, reason: 'cleaning' as const, remarks: null },
    { id: 'past', startDate: addDaysIso(today, -20), endDate: addDaysIso(today, -19), reason: 'cleaning' as const, remarks: null },
  ] }
  mocks.discovery.mockResolvedValue({ ...data, closuresByCentreId: new Map([['nea_2', closure]]) })
  const view = render(<HomeFavourites onViewAll={vi.fn()} />)
  const card = await screen.findByRole('button', { name: /Maxwell Food Centre/ })
  const expected = new Date(`${future}T00:00:00+08:00`).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' })
  expect(card.textContent).toContain(`Upcoming Closures: ${expected}`)
  expect(view.container.querySelectorAll('.home-favourite-closure')).toHaveLength(2)
  expect(screen.getByText('Upcoming Closures: N.A.')).toBeTruthy()
  expect(screen.getByText('Tap a card to view details and updated closure information.')).toBeTruthy()
  expect(card.textContent).not.toContain('check latest dates')
})

test('every Home favourite has an address row, including explicit missing data', async () => {
  const data = await stubCentreData.fetchDiscoveryData()
  mocks.discovery.mockResolvedValue({ ...data, centres: data.centres.map(centre => ({ ...centre, address: centre.id === 'nea_2' ? '1 Kadayanallur Street, Singapore 069184' : null, postalCode: null })) })
  const view = render(<HomeFavourites onViewAll={vi.fn()} />)
  await screen.findByRole('heading', { name: 'Your favourite locations' })
  await screen.findByText('1 Kadayanallur Street, Singapore 069184')
  expect(view.container.querySelectorAll('.home-favourite-address')).toHaveLength(2)
  expect(screen.getByText('Address unavailable')).toBeTruthy()
})
