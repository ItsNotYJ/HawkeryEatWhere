import { expect, test } from 'vitest'
import { selfCheck } from '../src/contract/stubs/stubs'

test('stub self-check invariants hold', async () => {
  await expect(selfCheck()).resolves.toBeUndefined()
})
