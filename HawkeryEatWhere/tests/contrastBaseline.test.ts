import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import fc from 'fast-check'

// Property 13: Contrast baseline
// Validates: Requirements R13 AC1
//
// The approved text-on-background token pairs are declared, once, in the comment
// block of src/styles/global.css. This test parses that declared list and the
// token color values from the same file, then asserts the WCAG contrast ratio
// clears 4.5:1 (essential text) or 3:1 for a pair flagged "large-text".

const cssPath = fileURLToPath(new URL('../src/styles/global.css', import.meta.url))
const css = readFileSync(cssPath, 'utf8')

// Resolve --color-* token declarations to their hex values from :root.
function parseTokens(source: string): Map<string, string> {
  const tokens = new Map<string, string>()
  const re = /(--color-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\b/g
  for (const m of source.matchAll(re)) tokens.set(m[1], m[2])
  return tokens
}

// Parse the declared "--color-x on --color-y" pairs, carrying any large-text flag.
function parsePairs(source: string): { fg: string; bg: string; largeText: boolean }[] {
  const re = /(--color-[a-z0-9-]+)\s+on\s+(--color-[a-z0-9-]+)([^\n]*)/g
  const pairs: { fg: string; bg: string; largeText: boolean }[] = []
  for (const m of source.matchAll(re)) {
    pairs.push({ fg: m[1], bg: m[2], largeText: /large-text/.test(m[3]) })
  }
  return pairs
}

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.slice(1)
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// WCAG 2.x relative luminance.
function relativeLuminance(hex: string): number {
  const chan = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2]
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

const tokens = parseTokens(css)
const pairs = parsePairs(css)

test('global.css declares resolvable text-on-background token pairs', () => {
  expect(pairs.length).toBeGreaterThan(0)
  for (const { fg, bg } of pairs) {
    expect(tokens.has(fg), `missing token ${fg}`).toBe(true)
    expect(tokens.has(bg), `missing token ${bg}`).toBe(true)
  }
})

test('every declared pair meets its WCAG contrast baseline', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: pairs.length - 1 }), (i) => {
      const { fg, bg, largeText } = pairs[i]
      const ratio = contrastRatio(tokens.get(fg)!, tokens.get(bg)!)
      const min = largeText ? 3 : 4.5
      expect(
        ratio,
        `${fg} on ${bg} = ${ratio.toFixed(2)}:1, needs ${min}:1`,
      ).toBeGreaterThanOrEqual(min)
    }),
    { numRuns: 100 },
  )
})
