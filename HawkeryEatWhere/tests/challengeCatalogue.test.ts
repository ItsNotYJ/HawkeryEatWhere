import { expect, test } from 'vitest'
import { CHALLENGES, parseChallenge } from '../src/features/trails/challengeSeed'

test('all nine demo catalogue entries validate and keep their unique IDs', () => {
  expect(CHALLENGES).toHaveLength(9)
  expect(CHALLENGES.filter(challenge => challenge.demo)).toHaveLength(6)
  expect(new Set(CHALLENGES.map(challenge => challenge.id)).size).toBe(9)
  for (const challenge of CHALLENGES) expect(parseChallenge(challenge.id, challenge)).toEqual(challenge)
})

test('catalogue validation rejects unsupported activity, unsafe rewards and malformed text', () => {
  const original = CHALLENGES[0]
  for (const invalid of [
    null,
    { ...original, objective: '' },
    { ...original, tasks: [] },
    { ...original, tasks: [42] },
    { ...original, expiryMs: Number.NaN },
    { ...original, criteria: { target: -1, activity: 'centre_visit' } },
    { ...original, criteria: { target: 1, activity: 'client_award' } },
    { ...original, reward: { kind: 'points', points: 1000000 } },
    { ...original, reward: { kind: 'badge', badgeId: '../another-record' } },
    { ...original, requiresJoining: 'yes' },
  ]) expect(() => parseChallenge(original.id, invalid)).toThrow('A challenge definition is invalid.')
  expect(() => parseChallenge('../record', original)).toThrow()
})
