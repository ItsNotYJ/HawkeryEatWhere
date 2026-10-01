// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test } from 'vitest'
import { act } from 'react'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// Unit test for the shared SimulatedValue component.
// Requirements: R15 AC1 (visible "simulated" label adjacent to the value),
// R15 AC2 (value is never presented as real money).

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import SimulatedValue from '../src/components/SimulatedValue'

let container: HTMLElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(cents: number, label?: string) {
  act(() => {
    root.render(createElement(SimulatedValue, { cents, label }))
  })
}

test('renders a visible "simulated" label adjacent to the amount (R15 AC1)', () => {
  render(12345)
  const amount = container.querySelector('.simulated-value-amount')
  const tag = container.querySelector('.simulated-value-tag')
  expect(amount?.textContent).toBe('123.45')
  // The tag carries the "simulated" label and sits next to the amount in the DOM.
  expect(tag?.textContent).toBe('simulated')
  expect(amount?.nextElementSibling).toBe(tag)
})

test('never presents the value as real money (R15 AC2)', () => {
  render(500)
  const text = container.textContent ?? ''
  // No currency symbol anywhere, and the simulated label is present.
  expect(text).not.toMatch(/[$€£¥₩]|SGD|USD/)
  expect(text).toContain('simulated')
  expect(text).toContain('5.00')
})
