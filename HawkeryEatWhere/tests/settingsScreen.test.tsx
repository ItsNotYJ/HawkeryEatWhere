// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SettingsScreen from '../src/features/auth/SettingsScreen'

const mocks = vi.hoisted(() => ({ profile: vi.fn(), logout: vi.fn() }))
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'owner', email: 'owner@example.com' } } }))
vi.mock('../src/features/auth/profileService', () => ({ getUserProfile: mocks.profile }))
vi.mock('../src/features/auth/authService', () => ({ signOutCurrentUser: mocks.logout }))
beforeEach(() => {
  mocks.profile.mockReset().mockResolvedValue({ displayName: 'Hawker Fan' })
  mocks.logout.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

test('shows saved username and email and confirms logout with pending feedback', async () => {
  render(<SettingsScreen />)
  expect(await screen.findByText('Hawker Fan')).toBeTruthy()
  expect(screen.getByText('owner@example.com')).toBeTruthy()
  vi.mocked(window.confirm).mockReturnValueOnce(false)
  fireEvent.click(screen.getByRole('button', { name: 'Logout' }))
  expect(mocks.logout).not.toHaveBeenCalled()
  let finish!: () => void
  mocks.logout.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
  fireEvent.click(screen.getByRole('button', { name: 'Logout' }))
  expect(screen.getByRole('button', { name: 'Logging out…' }).hasAttribute('disabled')).toBe(true)
  await act(async () => finish())
  expect(mocks.logout).toHaveBeenCalledOnce()
})

test('profile failure keeps logout available and both actions can retry', async () => {
  mocks.profile.mockRejectedValueOnce(new Error('offline'))
  mocks.logout.mockRejectedValueOnce(new Error('offline'))
  render(<SettingsScreen />)
  expect(await screen.findByText('Your username could not be loaded.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Retry username' }))
  expect(await screen.findByText('Hawker Fan')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Logout' }))
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Logout failed. Please try again.')
  fireEvent.click(screen.getByRole('button', { name: 'Logout' }))
  expect(mocks.logout).toHaveBeenCalledTimes(2)
})
