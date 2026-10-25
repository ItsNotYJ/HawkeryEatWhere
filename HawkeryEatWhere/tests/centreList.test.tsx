// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import CentreList from '../src/features/search/CentreList'
import type { CentreRecord } from '../src/lib/centreData/models'

afterEach(cleanup)
test('large lists page through every result, with stacked eligibility and separate details controls', () => {
  const records: CentreRecord[] = Array.from({ length: 121 }, (_, index) => ({ id: String(index), name: `Location ${index}`, latitude: 1.3, longitude: 103.8, address: null, postalCode: null, centreType: 'supermarket', stallCount: null, photoUrl: null, status: null, budgetMeal: true, source: { datasetId: 'gowhere', url: 'https://www.gowhere.gov.sg/cdcvouchers', fetchedAt: '', lastUpdatedAt: '' } }))
  const onOpen = vi.fn()
  render(<CentreList centres={records} origin={{ latitude: 1.3, longitude: 103.8 }} selectedCentreId={null} availabilityOf={() => 'unavailable'} onSelect={() => {}} onOpen={onOpen} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(40)
  const row = screen.getAllByRole('listitem')[0]
  expect(within(row).getByText('CDC accepted').parentElement).toBe(within(row).getByText('Budget meals').parentElement)
  fireEvent.click(within(row).getByRole('button', { name: 'View Details for Location 0' }))
  expect(onOpen).toHaveBeenCalledWith('0')
  for (let index = 0; index < 3; index++) fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(screen.getByText('Location 120')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
  expect(screen.getByText('Location 80')).toBeTruthy()
})
