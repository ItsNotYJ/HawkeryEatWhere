// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CentreMapProps } from '../src/features/search/CentreMap'
import { loadGoWhere } from '../src/lib/centreData/goWhere'
import SearchScreen from '../src/features/search/SearchScreen'
import { closeCentreDetails } from '../src/features/search/centreDetails/openCentreDetails'

vi.mock('../src/lib/centreData/goWhere', async (original) => ({ ...await original<object>(), loadGoWhere: vi.fn() }))
vi.mock('../src/features/search/CentreMap', () => ({ default: ({ centres, onOpen, selectedCentreId }: CentreMapProps) => <div data-testid="map" data-selected={selectedCentreId ?? ''}>{centres.map((row) => <button key={row.id} onClick={() => onOpen(row.id)}>{row.name}</button>)}</div> }))
const source = { datasetId: 'gowhere_merchants', url: 'https://www.gowhere.gov.sg/cdcvouchers', lastUpdatedAt: '2026-10-24T00:00:00Z', fetchedAt: new Date().toISOString() }
const base = { address: '1 Example Road', postalCode: '123456', latitude: 1.35, longitude: 103.83, stallCount: null, photoUrl: null, status: null, source }
const locations = [
  { ...base, id: 'gw_m_1', name: 'Budget Rice', centreType: 'hawker or heartland merchant' as const, budgetMeal: true },
  { ...base, id: 'gw_m_2', name: 'Neighbourhood Shop', centreType: 'hawker or heartland merchant' as const, budgetMeal: false },
  { ...base, id: 'gw_s_1', name: 'Nearby Supermarket', centreType: 'supermarket' as const, budgetMeal: false },
]
beforeEach(() => {
  vi.mocked(loadGoWhere).mockResolvedValue(locations)
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'denied' }) } })
})
afterEach(() => { cleanup(); closeCentreDetails(); vi.clearAllMocks() })

test('three categories select the correct locations and details credit GoWhere without NEA closure claims', async () => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Supermarkets', exact: true }))
  fireEvent.click(await screen.findByRole('button', { name: 'Nearby Supermarket', exact: true }))
  expect(screen.getByText(`Last retrieved ${source.fetchedAt.slice(0, 10)}.`)).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'GoWhere CDC voucher locations, GovTech' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Data sources and attribution' }))
  expect(screen.getByText('GoWhere CDC voucher locations, GovTech').closest('a')?.href).toBe(source.url)
  expect(screen.getByRole('link', { name: 'Singapore Open Data Licence v1.0' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Scheduled closures' })).toBeNull()
  const back = screen.getByRole('button', { name: 'Back to location details' })
  expect(back.classList.contains('centre-details-icon')).toBe(true)
  expect(back.querySelector('svg')).toBeTruthy()
  expect(back.textContent).toBe('')
  fireEvent.click(back)
  expect(screen.getByRole('heading', { name: 'Nearby Supermarket' })).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Data sources and attribution' }))
  fireEvent.click(screen.getByRole('button', { name: 'Back to results' }))
  fireEvent.click(screen.getByRole('button', { name: 'Budget meals', exact: true }))
  expect(await screen.findByRole('button', { name: 'Budget Rice', exact: true })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Nearby Supermarket', exact: true })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Hawker centres', exact: true }))
  expect(screen.queryByRole('button', { name: 'Neighbourhood Shop', exact: true })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Advanced Search' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Include CDC hawkers and heartland merchants' }))
  expect(await screen.findByRole('button', { name: 'Neighbourhood Shop', exact: true })).toBeTruthy()
})

test('GoWhere failure leaves NEA available and supports an independent retry', async () => {
  vi.mocked(loadGoWhere).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(locations)
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Supermarkets', exact: true }))
  fireEvent.click(await screen.findByRole('button', { name: 'Retry GoWhere' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Nearby Supermarket', exact: true })).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Hawker centres', exact: true }))
  expect(screen.getByRole('button', { name: 'Hawker centres', exact: true }).getAttribute('aria-pressed')).toBe('true')
})


test.each([
  ['Supermarkets', 'Suggest a supermarket', 'gw_s_1', 'supermarket'],
  ['Budget meals', 'Suggest a budget meal', 'gw_m_1', 'budget meal location'],
])('%s suggestions select only that category and avoid repeats', async (category, action, expected, kind) => {
  render(<SearchScreen />)
  fireEvent.click(screen.getByRole('button', { name: category, exact: true }))
  await waitFor(() => expect((screen.getByRole('button', { name: action }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.change(screen.getByRole('combobox', { name: 'Search centres' }), { target: { value: 'unmatched search' } })
  fireEvent.click(screen.getByRole('button', { name: action }))
  expect(screen.getByTestId('map').getAttribute('data-selected')).toBe(expected)
  expect((screen.getByRole('combobox', { name: 'Search centres' }) as HTMLInputElement).value).toBe('')
  fireEvent.click(screen.getByRole('button', { name: action }))
  expect(screen.getByText(`No further ${kind} is available within the current search radius. Start again to repeat suggestions.`)).toBeTruthy()
})
