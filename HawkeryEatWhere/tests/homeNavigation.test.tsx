// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import HomeScreen from '../src/features/home/HomeScreen'

vi.mock('../src/features/qrpayment/cdcQrService', () => ({ hasMerchantAccess: async () => false }))
vi.mock('../src/features/search/SearchScreen', () => ({ default: ({ onBack }: { onBack: () => void }) => <button onClick={onBack}>Back to Home</button> }))
afterEach(cleanup)

test('Search hides navigation and returns to Home using the shared fullscreen shell', () => {
  const view = render(<HomeScreen />)
  fireEvent.click(screen.getByRole('button', { name: 'Search', exact: true }))
  expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull()
  expect(view.container.querySelector('.home-screen-scanner')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }))
  expect(screen.getByRole('heading', { name: 'Home', exact: true })).toBeTruthy()
  expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeTruthy()
  expect(view.container.querySelector('.home-screen-scanner')).toBeNull()
})
