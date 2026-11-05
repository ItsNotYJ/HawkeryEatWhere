// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const { subscribe, subscribeStops, stop, stopTrails } = vi.hoisted(() => ({ subscribe: vi.fn(), subscribeStops: vi.fn(), stop: vi.fn(), stopTrails: vi.fn() }))
vi.mock('../src/features/trails/badgeSubscription', () => ({ subscribeToBadgeAwards: subscribe, subscribeToTrailStops: subscribeStops }))
const { default: BadgeCelebration } = await import('../src/features/trails/BadgeCelebration')
beforeEach(() => { subscribe.mockReset().mockReturnValue(stop); subscribeStops.mockReset().mockReturnValue(stopTrails); stop.mockClear(); stopTrails.mockClear() })
afterEach(cleanup)

test('new badges celebrate above the current screen, queue, restore focus and unsubscribe', () => {
  const { rerender, unmount } = render(<><button>Current screen</button><BadgeCelebration uid="owner" /></>)
  const current = screen.getByRole('button', { name: 'Current screen' })
  current.focus()
  expect(screen.queryByRole('dialog')).toBeNull()
  act(() => subscribe.mock.calls[0][1](['b_first_bite', 'b_kopi']))
  expect(screen.getByRole('dialog', { name: 'Congratulations!' })).toBeTruthy()
  expect(screen.getByText('First Bite')).toBeTruthy()
  expect(document.querySelector('.badge-celebration-confetti')).toBeTruthy()
  rerender(<><button>Another screen</button><BadgeCelebration uid="owner" /></>)
  expect(subscribe).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Yay!' }))
  expect(screen.getByText('Kopi Connoisseur')).toBeTruthy()
  const dialog = screen.getByRole('dialog')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(current)
  expect(screen.getByRole('button', { name: 'Another screen' })).toBeTruthy()
  unmount()
  expect(stop).toHaveBeenCalledOnce()
  expect(stopTrails).toHaveBeenCalledOnce()
})

test('a listener failure reports unavailable celebrations without fabricating awards', () => {
  render(<BadgeCelebration uid="owner" />)
  act(() => subscribe.mock.calls[0][2]())
  expect(screen.getByRole('status').textContent).toContain('Live achievement celebrations are unavailable')
  expect(screen.queryByRole('dialog')).toBeNull()
})


test('stop completions and badges share one dynamic dialog queue without losing either celebration', () => {
  render(<BadgeCelebration uid="owner" />)
  act(() => {
    subscribeStops.mock.calls[0][1]([{ trailId: 'trail-classics', stopId: 'stop-1' }, { trailId: 'trail-classics', stopId: 'stop-2' }])
    subscribe.mock.calls[0][1](['b_trailblazer'])
  })
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(screen.getByText(/You completed/).textContent).toContain('stop 1')
  expect(screen.getByText(/You completed/).textContent).toContain('Tanjong Pagar classics')
  expect(screen.getByText(/You completed/).textContent).not.toContain('earned')
  fireEvent.click(screen.getByRole('button', { name: 'Yay!' }))
  expect(screen.getByText(/You completed/).textContent).toContain('stop 2')
  fireEvent.click(screen.getByRole('button', { name: 'Yay!' }))
  expect(screen.getByText('Trailblazer')).toBeTruthy()
  expect(screen.queryByText(/You completed/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Yay!' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
