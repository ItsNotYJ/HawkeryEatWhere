import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, getDocs, collection, setDoc } from 'firebase/firestore'

// Runs the trusted rewards Functions logic against the Firestore emulator, then checks
// the Firestore rules for the records it writes. Run through npm run test:firestore.

const PROJECT = 'demo-hawkeryeatwhere'
let rules: RulesTestEnvironment
let fns: typeof import('../functions/src/rewards')

beforeAll(async () => {
  process.env.GCLOUD_PROJECT = PROJECT
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
  rules = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
  })
  fns = await import('../functions/src/rewards')
}, 30000)

beforeEach(async () => {
  await rules.clearFirestore()
})

afterAll(async () => {
  if (rules) await rules.cleanup()
})

async function seedPoints(uid: string, pointsBalance: number) {
  await rules.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', uid, 'loyalty', 'points'), { pointsBalance })
  })
}

async function readAsServer(uid: string) {
  let state = { balance: 0, vouchers: 0, events: 0 }
  await rules.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    state = {
      balance: (await getDoc(doc(db, 'users', uid, 'loyalty', 'points'))).data()?.pointsBalance ?? 0,
      vouchers: (await getDocs(collection(db, 'users', uid, 'vouchers'))).size,
      events: (await getDocs(collection(db, 'users', uid, 'pointEvents'))).size,
    }
  })
  return state
}

test('redeeming deducts points and issues one voucher atomically, and a replay changes nothing', async () => {
  await seedPoints('u1', 500)
  const input = { requestId: 'redeem-1', payload: { rewardId: 'r_hew_2', costPoints: 200 } }

  const first = await fns.redeemRewardForUser('u1', input)
  expect(first.ok).toBe(true)
  if (!first.ok) return
  expect(first.result.pointsBalance).toBe(300)
  expect(await readAsServer('u1')).toEqual({ balance: 300, vouchers: 1, events: 1 })

  await rules.withSecurityRulesDisabled(async (ctx) => {
    const voucher = (await getDoc(doc(ctx.firestore(), 'users', 'u1', 'vouchers', first.result.voucherId))).data()!
    expect(voucher).toMatchObject({ rewardId: 'r_hew_2', valueCents: 200, used: false, simulated: true })
    expect(voucher.expiry.toMillis() - voucher.issuedAt.toMillis()).toBe(31 * 86400000)
  })

  const replay = await fns.redeemRewardForUser('u1', input)
  expect(replay).toEqual(first)
  const historicalReplay = await fns.redeemRewardForUser('u1', { ...input, payload: { rewardId: 'retired-catalogue-id', costPoints: 9999 } })
  expect(historicalReplay).toEqual(first)
  expect(await readAsServer('u1')).toEqual({ balance: 300, vouchers: 1, events: 1 })
})

test('initializing points saves zero and preserves an existing balance', async () => {
  expect(await fns.initializePointsForUser(undefined)).toEqual({ ok: false, error: { kind: 'unauthenticated' } })
  expect(await fns.initializePointsForUser('new-user')).toEqual({ ok: true, result: { pointsBalance: 0 } })
  expect(await readAsServer('new-user')).toEqual({ balance: 0, vouchers: 0, events: 0 })
  await seedPoints('new-user', 42)
  expect(await fns.initializePointsForUser('new-user')).toEqual({ ok: true, result: { pointsBalance: 42 } })
  expect(await readAsServer('new-user')).toEqual({ balance: 42, vouchers: 0, events: 0 })
})

test('supermarket rewards use trusted denomination values and reject forged point costs', async () => {
  await seedPoints('supermarket-owner', 10000)
  const forged = await fns.redeemRewardForUser('supermarket-owner', { requestId: 'forged-store', payload: { rewardId: 'r_fairprice_10', costPoints: 1 } })
  expect(forged).toEqual({ ok: false, error: { kind: 'validation' } })
  for (const [brand, dollars] of [['fairprice', 5], ['shengsiong', 10], ['coldstorage', 20]] as const) {
    const result = await fns.redeemRewardForUser('supermarket-owner', { requestId: `store-${brand}`, payload: { rewardId: `r_${brand}_${dollars}`, costPoints: dollars * 100 } })
    expect(result.ok).toBe(true)
    if (!result.ok) continue
    await rules.withSecurityRulesDisabled(async ctx => {
      const voucher = (await getDoc(doc(ctx.firestore(), 'users', 'supermarket-owner', 'vouchers', result.result.voucherId))).data()!
      expect(voucher).toMatchObject({ rewardId: `r_${brand}_${dollars}`, valueCents: dollars * 100, simulated: true, used: false })
    })
  }
  expect(await readAsServer('supermarket-owner')).toEqual({ balance: 6500, vouchers: 3, events: 3 })
})

test('a redemption the user cannot afford, or with a wrong price, changes nothing', async () => {
  await seedPoints('u2', 100)

  const poor = await fns.redeemRewardForUser('u2', { requestId: 'redeem-2', payload: { rewardId: 'r_hew_2', costPoints: 200 } })
  expect(poor).toEqual({ ok: false, error: { kind: 'conflict' } })

  const cheap = await fns.redeemRewardForUser('u2', { requestId: 'redeem-3', payload: { rewardId: 'r_hew_2', costPoints: 1 } })
  expect(cheap).toEqual({ ok: false, error: { kind: 'validation' } })

  const unknownReward = await fns.redeemRewardForUser('u2', { requestId: 'redeem-4', payload: { rewardId: 'unknown_reward', costPoints: 2000 } })
  expect(unknownReward).toEqual({ ok: false, error: { kind: 'validation' } })

  expect(await readAsServer('u2')).toEqual({ balance: 100, vouchers: 0, events: 0 })
})

test('callers without a session or request id are refused', async () => {
  const payload = { rewardId: 'r_hew_2', costPoints: 200 }
  expect(await fns.redeemRewardForUser(undefined, { requestId: 'x', payload })).toEqual({ ok: false, error: { kind: 'unauthenticated' } })
  expect(await fns.redeemRewardForUser('u3', { requestId: ' ', payload })).toEqual({ ok: false, error: { kind: 'missing_request_id' } })
  expect(await fns.redeemRewardForUser('u3', { requestId: 'bad/id', payload })).toEqual({ ok: false, error: { kind: 'validation' } })
})

test('deductPoints never takes the balance below zero, and clients cannot award points', async () => {
  await seedPoints('u4', 50)

  const ok = await fns.deductPointsForUser('u4', { requestId: 'd-1', payload: { points: 20, reason: 'Test deduction' } })
  expect(ok).toEqual({ ok: true, result: { pointsBalance: 30 } })

  const under = await fns.deductPointsForUser('u4', { requestId: 'd-2', payload: { points: 31, reason: 'Too many' } })
  expect(under).toEqual({ ok: false, error: { kind: 'conflict' } })

  const award = await fns.awardPointsForUser('u4', { requestId: 'a-1', payload: { points: 1000, reason: 'Free points' } })
  expect(award).toEqual({ ok: false, error: { kind: 'validation' } })

  expect(await readAsServer('u4')).toEqual({ balance: 30, vouchers: 0, events: 1 })
})

test('owners can read their points records, but nobody else can read them and no client can write them', async () => {
  await seedPoints('owner', 500)
  await fns.redeemRewardForUser('owner', { requestId: 'redeem-5', payload: { rewardId: 'r_hew_2', costPoints: 200 } })

  const mine = rules.authenticatedContext('owner').firestore()
  await assertSucceeds(getDoc(doc(mine, 'users', 'owner', 'loyalty', 'points')))
  await assertSucceeds(getDocs(collection(mine, 'users', 'owner', 'vouchers')))
  await assertSucceeds(getDocs(collection(mine, 'users', 'owner', 'pointEvents')))
  await assertFails(setDoc(doc(mine, 'users', 'owner', 'loyalty', 'points'), { pointsBalance: 99999 }))
  await assertFails(setDoc(doc(mine, 'users', 'owner', 'vouchers', 'fake'), { used: false, valueCents: 500 }))

  const other = rules.authenticatedContext('intruder').firestore()
  await assertFails(getDoc(doc(other, 'users', 'owner', 'loyalty', 'points')))
  await assertFails(getDocs(collection(other, 'users', 'owner', 'vouchers')))
})

test('every advertised reward ID redeems at its shown cost with 31 day validity', async () => {
  const { CATALOGUE } = await import('../src/features/rewards/rewardsData')
  await seedPoints('catalogue-owner', 20000)
  let balance = 20000
  for (const reward of CATALOGUE) {
    const result = await fns.redeemRewardForUser('catalogue-owner', { requestId: `catalogue-${reward.id}`, payload: { rewardId: reward.id, costPoints: reward.costPoints } })
    expect(result.ok, reward.id).toBe(true)
    if (!result.ok) continue
    balance -= reward.costPoints
    expect(result.result.pointsBalance).toBe(balance)
    await rules.withSecurityRulesDisabled(async ctx => {
      const voucher = (await getDoc(doc(ctx.firestore(), 'users', 'catalogue-owner', 'vouchers', result.result.voucherId))).data()!
      expect(voucher).toMatchObject({ rewardId: reward.id, costPoints: reward.costPoints, valueCents: reward.faceValueCents })
      expect(voucher.expiry.toMillis() - voucher.issuedAt.toMillis()).toBe(31 * 86400000)
    })
  }
  expect(await readAsServer('catalogue-owner')).toEqual({ balance, vouchers: CATALOGUE.length, events: CATALOGUE.length })
})
