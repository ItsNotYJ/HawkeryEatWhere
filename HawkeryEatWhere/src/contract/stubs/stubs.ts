import { validateAllocation, TRANSACTION_LIMIT_CENTS, POINTS_PER_SGD } from '../../features/qrpayment/money'
import { merchantSeed } from '../../features/qrpayment/merchantSeed'
// src/contract/stubs/index.ts
// In-repo stub implementation of CrossFeatureOperations against an in-memory model.
// Lets feature specs compile and run standalone, before functions/ exists.
// All amounts are integer cents. All values are simulated. No real money moves.

// ponytail: the stub fakes server-side trust and atomicity. It runs in the client
// or test process, so a determined client could bypass it. The real callable Function
// is the only trustworthy enforcer of Protected Record writes. Ceiling, no genuine
// trust boundary until functions/ exists. Upgrade path, implement callableOperations
// and set VITE_USE_REAL_FUNCTIONS. The idempotency and atomicity properties below run
// against the stub so behavior matches the real impl before the swap.

import { auth as defaultAuth } from '../../lib/firebase'
import type {
  AdvanceProgressPayload,
  AdvanceProgressResult,
  AwardPointsPayload,
  CommitInput,
  CrossFeatureOperations,
  DeductPointsPayload,
  OperationError,
  OperationResult,
  PointsResult,
  PurchasePayload,
  PurchaseResult,
  RedeemRewardPayload,
  RedeemRewardResult,
} from '../featureInterfaces'

// --- In-memory simulated record model (mirrors the Protected Record tree) ---

type Transaction = {
  transactionId: string
  merchantId: string
  amountCents: number
  allocation: PurchasePayload['allocation']
  at?: number
  merchantName?: string
  stallNumber?: string
  centreId?: string
  simulated?: true
  voucherId?: string
  pointsEarned: number
  pointsBalanceBefore?: number
  pointsBalanceAfter?: number
}
type Voucher = { voucherId: string; rewardId: string; costPoints: number; valueCents?: number; used?: boolean; expiry?: number }
type Progress = { progressId: string; challengeOrTrailId: string; step: string; completed: boolean }

export type UserRecord = {
  walletLinked?: boolean
  walletGeneralCents: number
  walletSupermarketCents: number
  pointsBalance: number
  transactions: Transaction[]
  receipts: Transaction[]
  vouchers: Voucher[]
  progress: Progress[]
}

function emptyRecord(): UserRecord {
  return {
    walletGeneralCents: 0,
    walletSupermarketCents: 0,
    pointsBalance: 0,
    transactions: [],
    receipts: [],
    vouchers: [],
    progress: [],
  }
}

// The only fields any operation may write. No real-money or external-payment field
// exists in this model, which is what Property 9 (simulated-only value) asserts. (R15 AC2)
export const SIMULATED_FIELDS: readonly (keyof UserRecord)[] = [
  'walletLinked',
  'walletGeneralCents',
  'walletSupermarketCents',
  'pointsBalance',
  'transactions',
  'receipts',
  'vouchers',
  'progress',
]

// Minimal shape the stub needs from Firebase auth, so tests can inject a fake caller.
type AuthLike = { currentUser: { uid: string } | null } | null

// A fail injector lets a test force one affected update to fail, exercising the
// all-or-nothing commit path (Property 5). It is called once per affected record key
// just before the single atomic apply; returning true aborts the whole commit.
export type FailInjector = (recordKey: string) => boolean

export type StubDeps = {
  auth?: AuthLike
  failInjector?: FailInjector
  // Injectable backing store so tests hold the reference and read pre/post state.
  store?: Map<string, UserRecord>
}

const err = <R>(kind: OperationError['kind']): OperationResult<R> => ({ ok: false, error: { kind } })

export function createStubOperations(deps: StubDeps = {}): CrossFeatureOperations {
  const getAuth = (): AuthLike => (deps.auth !== undefined ? deps.auth : defaultAuth)
  // Injectable backing store so tests hold the reference and read pre/post state. (Property 5)
  const store = deps.store ?? new Map<string, UserRecord>()
  // Idempotency ledger: uid -> (requestId -> prior committed result). (R8 AC7, R9 AC4)
  const committed = new Map<string, Map<string, OperationResult<unknown>>>()

  const record = (uid: string): UserRecord => {
    let r = store.get(uid)
    if (!r) {
      r = emptyRecord()
      store.set(uid, r)
    }
    return r
  }

  // Shared commit path: gate auth, require requestId, replay idempotent requests,
  // then apply all affected updates in one all-or-nothing step. (R8 AC3/4/6/7/8)
  function commit<T, R>(
    input: CommitInput<T>,
    affected: readonly string[],
    apply: (uid: string, draft: UserRecord) => OperationResult<R>,
  ): OperationResult<R> {
    const a = getAuth()
    const uid = a?.currentUser?.uid
    if (!uid) return err<R>('unauthenticated') // (R8 AC8)
    if (!input || typeof input.requestId !== 'string' || input.requestId.length === 0) {
      return err<R>('missing_request_id') // (R8 AC6)
    }

    const ledger = committed.get(uid) ?? new Map<string, OperationResult<unknown>>()
    const prior = ledger.get(input.requestId)
    if (prior) return prior as OperationResult<R> // replay, no further effect (R8 AC7, R9 AC4)

    // Single all-or-nothing commit: work on a draft, reject before any live mutation.
    const live = record(uid)
    const draft: UserRecord = structuredClone(live)

    for (const key of affected) {
      if (deps.failInjector?.(key)) return err<R>('internal') // forced update failure (R8 AC4)
    }

    const outcome = apply(uid, draft)
    if (!outcome.ok) return outcome // validation/conflict: nothing changed (R8 AC3)

    // Commit the draft wholesale, then record the idempotency marker atomically.
    store.set(uid, draft)
    ledger.set(input.requestId, outcome)
    committed.set(uid, ledger)
    return outcome
  }

  return {
    async commitSimulatedPurchase(input: CommitInput<PurchasePayload>) {
      return commit<PurchasePayload, PurchaseResult>(
        input,
        ['wallet', 'transaction', 'receipt', 'points', 'voucher', 'progress'],
        (_uid, draft) => {
          const p = input.payload
          if (!p?.allocation) return err<PurchaseResult>('validation')
          const { generalCents, supermarketCents, voucherCents } = p.allocation
          if (draft.walletLinked === false && generalCents + supermarketCents > 0) return err<PurchaseResult>('conflict')
          const limit = p.transactionLimitCents ?? TRANSACTION_LIMIT_CENTS
          if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 9_999_999) return err<PurchaseResult>('validation')
          const merchant = merchantSeed.find(m => m.id === p.merchantId)
          const voucher = draft.vouchers.find(v => v.voucherId === p.voucherId)
          if (!merchant || !validateAllocation(p.amountCents, p.allocation) || p.amountCents > Math.min(limit, TRANSACTION_LIMIT_CENTS) || (!merchant.isSupermarket && supermarketCents > 0) || Boolean(p.voucherId) !== (voucherCents > 0)) return err<PurchaseResult>('validation')
          if (voucherCents > 0 && (!voucher || voucher.used || voucher.valueCents !== voucherCents || (voucher.expiry !== undefined && voucher.expiry <= Date.now()))) return err<PurchaseResult>('conflict')
          const nextGeneral = draft.walletGeneralCents - generalCents
          const nextSupermarket = draft.walletSupermarketCents - supermarketCents
          if (nextGeneral < 0 || nextSupermarket < 0) return err<PurchaseResult>('conflict') // (R8 AC3)

          const pointsEarned = Math.floor(p.amountCents * POINTS_PER_SGD / 100)
          const transactionId = `txn_${draft.transactions.length + 1}`
          const txn: Transaction = {
            transactionId,
            merchantId: p.merchantId,
            amountCents: p.amountCents,
            allocation: p.allocation,
            at: Date.now(), merchantName: merchant.name, stallNumber: merchant.stallNumber, centreId: merchant.centreId, simulated: true,
            ...(p.voucherId ? { voucherId: p.voucherId } : {}),
            pointsEarned,
          }
          draft.walletGeneralCents = nextGeneral
          draft.walletSupermarketCents = nextSupermarket
          draft.transactions.push(txn)
          draft.receipts.push({ ...txn, pointsBalanceBefore: draft.pointsBalance, pointsBalanceAfter: draft.pointsBalance + pointsEarned })
          draft.pointsBalance += pointsEarned
          if (voucher) voucher.used = true
          return {
            ok: true,
            result: {
              transactionId,
              pointsEarned,
              walletBalanceCents: nextGeneral + nextSupermarket,
              ...(p.voucherId ? { voucherId: p.voucherId } : {}),
            },
          }
        },
      )
    },

    async awardPoints(input: CommitInput<AwardPointsPayload>) {
      return commit<AwardPointsPayload, PointsResult>(input, ['points'], (_uid, draft) => {
        const { points } = input.payload
        if (!Number.isInteger(points) || points < 0) return err<PointsResult>('validation')
        draft.pointsBalance += points
        return { ok: true, result: { pointsBalance: draft.pointsBalance } }
      })
    },

    async deductPoints(input: CommitInput<DeductPointsPayload>) {
      return commit<DeductPointsPayload, PointsResult>(input, ['points'], (_uid, draft) => {
        const { points } = input.payload
        if (!Number.isInteger(points) || points < 0) return err<PointsResult>('validation')
        if (draft.pointsBalance - points < 0) return err<PointsResult>('conflict') // (R7 AC2)
        draft.pointsBalance -= points
        return { ok: true, result: { pointsBalance: draft.pointsBalance } }
      })
    },

    async redeemReward(input: CommitInput<RedeemRewardPayload>) {
      return commit<RedeemRewardPayload, RedeemRewardResult>(
        input,
        ['points', 'voucher'],
        (_uid, draft) => {
          const { rewardId, costPoints } = input.payload
          if (!Number.isInteger(costPoints) || costPoints < 0) return err<RedeemRewardResult>('validation')
          if (draft.pointsBalance - costPoints < 0) return err<RedeemRewardResult>('conflict') // (R7 AC2)
          draft.pointsBalance -= costPoints
          const voucherId = `vch_${draft.vouchers.length + 1}`
          draft.vouchers.push({ voucherId, rewardId, costPoints })
          return { ok: true, result: { voucherId, pointsBalance: draft.pointsBalance } }
        },
      )
    },

    async advanceChallengeTrailProgress(input: CommitInput<AdvanceProgressPayload>) {
      return commit<AdvanceProgressPayload, AdvanceProgressResult>(
        input,
        ['progress'],
        (_uid, draft) => {
          const { challengeOrTrailId, step } = input.payload
          if (typeof challengeOrTrailId !== 'string' || challengeOrTrailId.length === 0) {
            return err<AdvanceProgressResult>('validation')
          }
          const progressId = `prg_${draft.progress.length + 1}`
          const completed = step === 'final'
          draft.progress.push({ progressId, challengeOrTrailId, step, completed })
          return { ok: true, result: { progressId, completed } }
        },
      )
    },
  }
}

// Default instance for the provider seam (src/contract/provider.ts, added later).
// Reads the live Firebase auth. (R9 AC1)
export const stubStore = new Map<string, UserRecord>()
export const stubOperations: CrossFeatureOperations = createStubOperations({ store: stubStore })

// --- Self-check ---
// ponytail: one runnable check covers the non-trivial commit guards (auth gating,
// requestId required, idempotent replay, underflow conflict, purchase all-or-nothing).
// The exhaustive property suite (tasks 5.2-5.6) replaces this. Call from a test or a
// node entry; throws on first broken invariant.
export async function selfCheck(): Promise<void> {
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`stub self-check failed: ${msg}`)
  }

  // Unauthenticated callers get an unauthenticated error. (R8 AC8)
  const anon = createStubOperations({ auth: null })
  const r1 = await anon.awardPoints({ requestId: 'a', payload: { points: 5, reason: 't' } })
  assert(!r1.ok && r1.error.kind === 'unauthenticated', 'anon should be unauthenticated')

  // Missing/empty requestId rejected. (R8 AC6)
  const ops = createStubOperations({ auth: { currentUser: { uid: 'u1' } } })
  const r2 = await ops.awardPoints({ requestId: '', payload: { points: 5, reason: 't' } })
  assert(!r2.ok && r2.error.kind === 'missing_request_id', 'empty requestId rejected')

  // Idempotent replay returns the prior result once. (R8 AC7, R9 AC4)
  const first = await ops.awardPoints({ requestId: 'r1', payload: { points: 10, reason: 't' } })
  const replay = await ops.awardPoints({ requestId: 'r1', payload: { points: 999, reason: 't' } })
  assert(first.ok && first.result.pointsBalance === 10, 'first awards 10')
  assert(replay.ok && replay.result.pointsBalance === 10, 'replay returns prior, no new effect')

  // Underflow on deduction yields conflict, balance unchanged. (R8 AC3)
  const under = await ops.deductPoints({ requestId: 'r2', payload: { points: 50, reason: 't' } })
  assert(!under.ok && under.error.kind === 'conflict', 'deduction underflow is conflict')
  const after = await ops.awardPoints({ requestId: 'r3', payload: { points: 0, reason: 't' } })
  assert(after.ok && after.result.pointsBalance === 10, 'balance unchanged after conflict')

  // Purchase over an empty wallet is all-or-nothing: conflict, nothing commits. (R8 AC3/AC4)
  const buy = await ops.commitSimulatedPurchase({
    requestId: 'r4',
    payload: { merchantId: 'm1', amountCents: 500, allocation: { generalCents: 500, supermarketCents: 0, voucherCents: 0, otherCents: 0, cashCents: 0 } },
  })
  assert(!buy.ok && buy.error.kind === 'conflict', 'purchase over empty wallet is conflict')
}
