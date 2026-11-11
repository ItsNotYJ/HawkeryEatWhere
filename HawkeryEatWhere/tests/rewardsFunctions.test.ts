import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const adminFirestore = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin/firestore')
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

async function seedMembership(uid: string, earned: number, at = Date.now(), balance = earned) {
  const { getFirestore, Timestamp } = adminFirestore
  const db = getFirestore()
  await db.doc(`users/${uid}/loyalty/points`).set({ pointsBalance: balance })
  await db.doc(`users/${uid}/pointEvents/seed`).set({ points: earned, at: Timestamp.fromMillis(at) })
}

test('tier vouchers reconcile concurrently once per year, preserve used vouchers and include skipped tiers', async () => {
  const { getFirestore } = adminFirestore
  const db = getFirestore()
  await seedMembership('tiers', 3500, Date.now(), 0)
  expect(await fns.syncMembershipPerksForUser(undefined)).toMatchObject({ ok: false, error: { kind: 'unauthenticated' } })
  expect((await Promise.all([fns.syncMembershipPerksForUser('tiers'), fns.syncMembershipPerksForUser('tiers')])).every(value => value.ok)).toBe(true)
  const vouchers = await db.collection('users/tiers/vouchers').get()
  expect(vouchers.docs.map(doc => doc.data().valueCents).sort((a, b) => a - b)).toEqual([200, 500, 1000])
  expect(vouchers.docs.every(doc => doc.data().costPoints === 0 && doc.data().simulated)).toBe(true)
  expect(vouchers.docs.every(doc => doc.data().expiry.toMillis() - doc.data().issuedAt.toMillis() === 31 * 86400000)).toBe(true)
  await vouchers.docs[0].ref.update({ used: true })
  await fns.syncMembershipPerksForUser('tiers')
  expect((await db.collection('users/tiers/vouchers').get()).size).toBe(3)
  expect((await vouchers.docs[0].ref.get()).data()?.used).toBe(true)
  expect((await db.doc('users/tiers/loyalty/points').get()).data()?.pointsBalance).toBe(0)
})

test.each([[0, 0, 'Member'], [500, 1, 'Silver'], [1500, 5, 'Gold'], [3500, 10, 'Platinum']])('purchase uses annual tier %s and immediately deducts cashback exactly once', async (earned, rate, tier) => {
  const { getFirestore } = adminFirestore
  const db = getFirestore()
  const { commitPurchase } = await import('../functions/src/qrpayment')
  await seedMembership('cashback', earned as number, Date.now(), 0)
  const cashback = Math.floor(1099 * (rate as number) / 100)
  const input = { requestId: 'cashback-purchase', payload: { merchantId: 'm2', amountCents: 1099, cashbackCents: cashback, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 0, otherCents: 1099 - cashback, cashCents: 0 } } }
  const first = await commitPurchase('cashback', input)
  expect(first.ok).toBe(true)
  if (!first.ok) return
  const receipt = (await db.doc(`users/cashback/receipts/${first.result.transactionId}`).get()).data()!
  expect(receipt).toMatchObject({ membershipTier: tier, cashbackPercent: rate, cashbackCents: cashback, originalAmountCents: 1099, amountCents: 1099 - cashback, allocation: { otherCents: 1099 - cashback } })
  expect(await commitPurchase('cashback', input)).toEqual(first)
  expect((await db.collection('users/cashback/transactions').get()).size).toBe(1)
  expect((await db.collection('users/cashback/vouchers').get()).docs.every(doc => !doc.id.startsWith('cashback_'))).toBe(true)
  expect(await commitPurchase('cashback', { ...input, requestId: 'forged', payload: { ...input.payload, cashbackCents: 500, allocation: { ...input.payload.allocation, otherCents: 599 } } })).toMatchObject({ ok: false, error: { kind: 'conflict' } })
})

test('crossing a tier issues its voucher immediately and cashback starts on the following purchase', async () => {
  const { getFirestore } = adminFirestore
  const db = getFirestore()
  const { commitPurchase } = await import('../functions/src/qrpayment')
  await seedMembership('crossing', 499)
  const payload = { merchantId: 'm2', amountCents: 100, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 0, otherCents: 100, cashCents: 0 } }
  const first = await commitPurchase('crossing', { requestId: 'first', payload })
  expect(first.ok).toBe(true)
  if (!first.ok) return
  expect((await db.doc(`users/crossing/receipts/${first.result.transactionId}`).get()).data()?.cashbackCents).toBe(0)
  expect((await db.collection('users/crossing/vouchers').get()).docs.map(value => value.data().valueCents)).toEqual([200])
  const second = await commitPurchase('crossing', { requestId: 'second', payload })
  expect(second.ok).toBe(true)
  if (second.ok) expect((await db.doc(`users/crossing/receipts/${second.result.transactionId}`).get()).data()).toMatchObject({ cashbackCents: 1, amountCents: 99 })
})

test('prior year points grant neither current perks nor cashback, next year vouchers have distinct identifiers', async () => {
  const { getFirestore, Timestamp } = adminFirestore
  const db = getFirestore()
  const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear()
  await seedMembership('old-tier', 3500, Date.UTC(year - 1, 5, 1))
  expect(await fns.syncMembershipPerksForUser('old-tier')).toMatchObject({ ok: true, result: { pointsEarnedYear: 0 } })
  expect((await readAsServer('old-tier')).vouchers).toBe(0)
  await seedMembership('next-year', 3500)
  await fns.syncMembershipPerksForUser('next-year')
  const { prepareMembershipPerks } = await import('../functions/src/membership')
  const nextYear = Timestamp.fromMillis(Date.UTC(year + 1, 0, 1) - 8 * 60 * 60 * 1000)
  await db.doc('users/next-year/pointEvents/next').set({ points: 3500, at: nextYear })
  await db.runTransaction(async tx => (await prepareMembershipPerks(tx, db, 'next-year', 0, nextYear)).apply())
  expect((await db.collection('users/next-year/vouchers').get()).size).toBe(6)
})

test('trusted trail points grant tier vouchers and failed purchase writes roll back perks', async () => {
  const { getFirestore } = adminFirestore
  const db = getFirestore()
  await seedMembership('bonus-tier', 499)
  await db.runTransaction(tx => fns.awardPointsInTransaction(tx, db, 'bonus-tier', { requestId: 'bonus', awards: [{ points: 1, reason: 'Trail stop' }] }))
  expect((await readAsServer('bonus-tier')).vouchers).toBe(1)
  await seedMembership('rollback-tier', 499)
  const { commitPurchase } = await import('../functions/src/qrpayment')
  expect(await commitPurchase('rollback-tier', { requestId: 'fail', payload: { merchantId: 'm2', amountCents: 100, allocation: { generalCents: 0, supermarketCents: 0, voucherCents: 0, otherCents: 100, cashCents: 0 } } }, async () => ({ apply: () => { throw new Error('Write failure') } }))).toMatchObject({ ok: false })
  expect(await readAsServer('rollback-tier')).toEqual({ balance: 499, events: 1, vouchers: 0 })
})

test('legacy and CDC QR allocations receive net wallet deductions while General vouchers never earn cashback', async () => {
  const { getFirestore, Timestamp } = adminFirestore
  const db = getFirestore()
  const { commitPurchase } = await import('../functions/src/qrpayment')
  await seedMembership('cdc-cashback', 3500)
  await db.doc('users/cdc-cashback/wallet/cdc').set({ generalCents: 900, supermarketCents: 0, generalExpiry: Timestamp.fromMillis(Date.now() + 86400000) })
  const paid = await commitPurchase('cdc-cashback', { requestId: 'cdc', payload: { merchantId: 'm2', amountCents: 1000, allocation: { generalCents: 1000, supermarketCents: 0, otherCents: 0, cashCents: 0, voucherCents: 0 } } })
  expect(paid.ok).toBe(true)
  expect((await db.doc('users/cdc-cashback/wallet/cdc').get()).data()?.generalCents).toBe(0)
  const voucher = (await db.collection('users/cdc-cashback/vouchers').get()).docs.find(doc => doc.data().valueCents === 200)!
  const spent = await commitPurchase('cdc-cashback', { requestId: 'voucher', payload: { merchantId: 'm2', amountCents: 200, voucherId: voucher.id, allocation: { generalCents: 0, supermarketCents: 0, otherCents: 0, cashCents: 0, voucherCents: 200 } } })
  expect(spent.ok).toBe(true)
  if (spent.ok) expect((await db.doc(`users/cdc-cashback/receipts/${spent.result.transactionId}`).get()).data()?.cashbackCents).toBe(0)
})
