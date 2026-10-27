import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import {
  BADGES,
  CATALOGUE,
  CATEGORIES,
  TIERS,
  tierFor,
  type Reward,
  type VoucherStatus,
  type WalletVoucher,
} from './rewardsData'
import {
  getModel,
  observeRewards,
  retryRewards,
  redeemReward,
  subscribe,
  type RedeemOutcome,
} from './rewardsStore'
import VoucherDetails from './VoucherDetails'
import VoucherArtwork from './VoucherArtwork'
import TierIcon from './TierIcon'
import PointsHistory from './PointsHistory'
import './rewards.css'

// Rewards feature screen. Three sections map to the reward use cases.
// Rewards covers Browse Rewards (UC-32), View Reward Details (UC-26) and Redeem (UC-33).
// Wallet covers Manage Reward Wallet (UC-28).
// Points covers View Hawker Points (UC-27) and View Badges and Streaks (UC-29).
// All values are simulated. Redemption commits through the Cross Feature Contract.

type Section = 'Vouchers' | 'Wallet' | 'Points'
const SECTIONS: readonly Section[] = ['Vouchers', 'Wallet', 'Points']

const formatPoints = (n: number) => n.toLocaleString()

const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

type RedeemFailReason = Exclude<(RedeemOutcome & { ok: false })['reason'], 'guest'>

const REDEEM_MESSAGES: Record<RedeemFailReason, string> = {
  conflict: 'You do not have enough Hawker Points for this reward.',
  validation: 'This voucher is unavailable from the rewards service. Please try again later.',
  unauthenticated: 'Please sign in to redeem rewards.',
  internal: 'The rewards service is unavailable right now. Please try again later.',
  missing_request_id: 'This reward could not be redeemed. Please try again.',
}

function RewardsScreen({ initialSection = 'Vouchers', initialRewardId }: { initialSection?: Section; initialRewardId?: string }) {
  const model = useSyncExternalStore(subscribe, getModel)
  const [section, setSection] = useState<Section>(initialSection)
  const [tiersOpen, setTiersOpen] = useState(false)
  const [entryRewardId, setEntryRewardId] = useState(initialRewardId)

  const tier = tierFor(model.pointsEarnedYear)
  useEffect(observeRewards, [])

  return (
    <div className="rewards">
      {tiersOpen && <MembershipTiers onClose={() => setTiersOpen(false)} />}
      {/* Points balance banner, shown on every section (UC-27 summary). */}
      <header className="rewards-banner">
        <div>
          <p className="rewards-banner-label">Hawker Points</p>
          <p className="rewards-banner-value">
            {model.mode === 'live' ? formatPoints(model.pointsBalance) : '—'}
            <span className="rewards-banner-unit"> pts</span>
          </p>
        </div>
        <button type="button" className="rewards-medal" aria-label="View membership tiers" aria-haspopup="dialog" aria-expanded={tiersOpen} onClick={() => setTiersOpen(true)}>{model.mode === 'live' ? <><TierIcon tier={tier.current.name} /><strong>{tier.current.name}</strong></> : <strong>Membership unavailable</strong>}</button>
        <div className="banner-progress">
          <p>Points earned this year: {formatPoints(model.pointsEarnedYear)}</p>
          <progress aria-label="Progress to next membership tier" max={100} value={tier.fraction * 100} />
          <span>{model.mode !== 'live' ? 'Loading your progress' : tier.next ? `${formatPoints(tier.pointsToNext)} points to ${tier.next.name}` : 'Highest tier reached'}</span>
        </div>
      </header>

      {model.notice && (
        <div className="rewards-notice" role="status">
          <p>{model.notice}</p>
          {model.canRetry && (
            <button type="button" className="rewards-retry" onClick={() => void retryRewards()}>
              Try again
            </button>
          )}
        </div>
      )}

<p className="rewards-expiry">Points expire on 31 December each year. Tap on Membership Icon to view other tiers.</p>

      {/* Section tabs. */}
      <nav className="rewards-tabs" aria-label="Rewards sections">
        {SECTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className={`rewards-tab${section === s ? ' is-active' : ''}`}
            aria-current={section === s ? 'page' : undefined}
            onClick={() => setSection(s)}
          >
            {s}
          </button>
        ))}
      </nav>

      <div className="rewards-body">
        {section === 'Vouchers' && <BrowseRewards initialRewardId={entryRewardId} onEntryClosed={() => setEntryRewardId(undefined)} />}
        {section === 'Wallet' && <WalletView />}
        {section === 'Points' && <PointsView />}
      </div>
    </div>
  )
}

// Browse Rewards (UC-32), with the detail and redeem sheet (UC-26, UC-33).

function BrowseRewards({ initialRewardId, onEntryClosed }: { initialRewardId?: string; onEntryClosed: () => void }) {
  const model = useSyncExternalStore(subscribe, getModel)
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>('Supermarket')
  const [selected, setSelected] = useState<Reward | null>(() => CATALOGUE.find(reward => reward.id === initialRewardId) ?? null)

  const rewards = useMemo(
    () => CATALOGUE.filter((r) => r.category === filter),
    [filter],
  )

  return (
    <section aria-label="Available rewards">
      {/* Category filter (UC-32 A2). */}
      <div className="rewards-filters" role="tablist" aria-label="Filter rewards by category">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={filter === c}
            className={`rewards-chip${filter === c ? ' is-active' : ''}`}
            onClick={() => setFilter(c)}
          >
            {c}
          </button>
        ))}
      </div>

      {rewards.length === 0 ? (
        <p className="rewards-empty">No rewards available in this category.</p>
      ) : (
        <ul className="rewards-list">
          {rewards.map((reward) => {
            const affordable = model.pointsBalance >= reward.costPoints
            const redeemable = reward.available && affordable && model.mode === 'live'
            return (
              <li key={reward.id}>
                <button type="button" className={`reward-card${reward.brand ? ' reward-card--supermarket' : ''}`} onClick={() => setSelected(reward)}>
                  <VoucherArtwork rewardId={reward.id} /><span className="reward-card-main">
                    <span className="reward-card-title">{reward.title}</span>
                    <span className="reward-card-desc">{reward.description}</span>
                    <span className="reward-card-cost">{formatPoints(reward.costPoints)} pts</span>
                  </span>
                  {/* Eligibility indicator is never colour-only (R13 AC3): each state
                      carries its own text label. */}
                  <span
                    className={`reward-status reward-status--${
                      !reward.available ? 'out' : redeemable ? 'ok' : 'low'
                    }`}
                  >
                    {!reward.available ? 'Unavailable' : affordable ? 'Claim voucher' : 'View voucher'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {selected && <RewardSheet reward={selected} onClose={() => { setSelected(null); onEntryClosed() }} />}
    </section>
  )
}

// Reward detail and redemption confirmation (UC-26 then UC-33).
function RewardSheet({ reward, onClose }: { reward: Reward; onClose: () => void }) {
  const model = useSyncExternalStore(subscribe, getModel)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RedeemOutcome | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const element = dialog.current
    element?.showModal()
    return () => { element?.close(); previous?.focus() }
  }, [])

  const affordable = model.pointsBalance >= reward.costPoints
  const canRedeem = reward.available && affordable && model.mode === 'live' && !busy

  async function onRedeem() {
    setBusy(true)
    setResult(null)
    try { setResult(await redeemReward(reward)) }
    catch { setResult({ ok: false, reason: 'internal' }) }
    finally { setBusy(false) }
  }

  // Rendered through a portal to document.body, so the sheet escapes the animated
  // page wrapper stacking context and overlays the bottom navbar instead of sitting under it.
  return createPortal(
      <dialog
        ref={dialog}
        className="rewards-sheet"
        aria-modal="true"
        aria-labelledby="reward-sheet-title"
        onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
        onClick={event => {
          if (event.target !== event.currentTarget || busy) return
          const box = event.currentTarget.getBoundingClientRect()
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose()
        }}
      >
        <button type="button" className="rewards-sheet-close" aria-label="Close" disabled={busy} onClick={onClose}>
          ✕
        </button>

        {result?.ok ? (
          // Redemption success, the UC-33 post condition.
          <div className="rewards-success">
            <p className="rewards-success-emoji" aria-hidden="true">🎉</p>
            <h2 id="reward-sheet-title">Shiok! It’s yours.</h2>
            <p>
              Your voucher for <strong>{reward.title}</strong> has been added to your Reward Wallet.
            </p>
            <button type="button" className="rewards-primary" onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <>
            <VoucherArtwork rewardId={reward.id} /><p className="detail-label">Your next little treat</p><h2 id="reward-sheet-title">{reward.title}</h2>
            <p className="rewards-sheet-desc">{reward.description}</p>

            <dl className="rewards-sheet-meta">
              <div>
                <dt>Point cost</dt>
                <dd>{formatPoints(reward.costPoints)} pts</dd>
              </div>
              {reward.faceValueCents !== undefined && (
                <div>
                  <dt>Voucher value</dt>
                  <dd>
                    ${(reward.faceValueCents / 100).toFixed(2)}
                  </dd>
                </div>
              )}
              <div>
                <dt>Validity</dt>
                <dd>{reward.validityDays} days after redemption</dd>
              </div>
              <div>
                <dt>Availability</dt>
                <dd>{reward.available ? 'Available' : 'Out of stock'}</dd>
              </div>
            </dl>

            {/* Eligibility result (UC-26 steps 4-5). */}
            {!busy && !result && <p
              className={`rewards-eligibility rewards-eligibility--${
                canRedeem ? 'ok' : 'blocked'
              }`}
            >
              {!reward.available
                ? 'This reward is currently unavailable.'
                : model.mode !== 'live'
                  ? 'Sign in to redeem this reward.'
                  : affordable
                    ? 'You have enough Hawker Points for this reward.'
                    : `You need ${formatPoints(reward.costPoints - model.pointsBalance)} more points.`}
            </p>}

            {result && !result.ok && result.reason !== 'guest' && (
              <p className="rewards-error" role="alert">
                {REDEEM_MESSAGES[result.reason]}
              </p>
            )}

            {(canRedeem || busy) && <button
              type="button"
              className="rewards-primary"
              disabled={busy}
              aria-busy={busy}
              onClick={onRedeem}
            >
              {busy && <span className="rewards-button-spinner" aria-hidden="true" />}
              {busy ? 'Redeeming…' : `Redeem for ${formatPoints(reward.costPoints)} pts`}
            </button>}
          </>
        )}
      </dialog>,
    document.body,
  )
}

// Manage Reward Wallet (UC-28).

const WALLET_FILTERS: readonly ('all' | VoucherStatus)[] = ['all', 'available', 'used', 'expired']

function WalletView() {
  const [selected, setSelected] = useState<WalletVoucher | null>(null)
  const model = useSyncExternalStore(subscribe, getModel)
  const [status, setStatus] = useState<(typeof WALLET_FILTERS)[number]>('all')

  const vouchers = useMemo(
    () => (status === 'all' ? model.vouchers : model.vouchers.filter((v) => v.status === status)),
    [model.vouchers, status],
  )

  return (
    <section aria-label="Reward wallet">
      {selected && <VoucherDetails key={selected.voucherId} voucher={selected} onClose={() => setSelected(null)} onUsed={() => void retryRewards()} />}
      <div className="rewards-filters" role="tablist" aria-label="Filter vouchers by status">
        {WALLET_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={status === f}
            className={`rewards-chip${status === f ? ' is-active' : ''}`}
            onClick={() => setStatus(f)}
          >
            {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {model.mode !== 'live' ? <p className="rewards-empty" role="status">{model.mode === 'loading' ? 'Loading your vouchers…' : 'Your vouchers are unavailable. Please retry above.'}</p> : vouchers.length === 0 ? (
        <p className="rewards-empty">
          {model.vouchers.length === 0
            ? 'Your reward wallet is empty. Redeem a reward to get started.'
            : 'No vouchers match this filter.'}
        </p>
      ) : (
        <ul className="rewards-list">
          {vouchers.map((v) => (
            <li key={v.voucherId}>
              <button type="button" className={`voucher-card voucher-card--${v.status}`} onClick={() => setSelected(v)}>
                <VoucherArtwork rewardId={v.rewardId} valueCents={v.faceValueCents} compact /><div className="voucher-card-main">
                  <span className="voucher-card-title">{v.title}</span>
                  {v.faceValueCents !== undefined && (
                    <span className="voucher-card-value">
                      ${(v.faceValueCents / 100).toFixed(2)}
                    </span>
                  )}
                  <span className="voucher-card-dates">
                    {v.status === 'expired'
                      ? `Expired ${formatDate(v.expiresAt)}`
                      : `Valid until ${formatDate(v.expiresAt)}`}
                  </span>
                </div>
                <span className={`voucher-status voucher-status--${v.status}`}>
                  {v.status[0].toUpperCase() + v.status.slice(1)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// View Hawker Points (UC-27) and View Badges and Streaks (UC-29).

function PointsView() {
  const model = useSyncExternalStore(subscribe, getModel)

  return (
    <section aria-label="Hawker Points, badges and streaks">
      {/* Tier progress (UC-27) remains in the shared points banner. */}

      {/* Dining streak (UC-29). */}
      <div className="rewards-panel streak-panel">
        <div className="streak-figure"><span className="streak-flame" aria-hidden="true">🔥</span>
          <span className="streak-count">{model.mode === 'live' ? model.streak.current : '—'}</span>
          <span className="streak-unit">day streak</span>
        </div>
        <div className="streak-detail">
          <p className="streak-best">Best: {model.streak.best} days</p>
          <p className="streak-hint">A qualifying visit keeps your streak going.</p>
        </div>
      </div>

      {/* Badges (UC-29). */}
      <h3 className="rewards-subhead">Badges</h3>
      <ul className="badge-grid">
        {BADGES.map((b) => (
          <li key={b.id} className={`badge${model.badges.includes(b.id) ? '' : ' is-locked'}`}>
            <span className="badge-emoji" aria-hidden="true">{b.emoji}</span>
            <span className="badge-name">{b.name}</span>
            <span className="badge-desc">{b.description}</span>
            <span className="badge-state">{model.badges.includes(b.id) ? 'Earned' : 'Locked'}</span>
          </li>
        ))}
      </ul>

      {/* Recent points history. */}
      {model.mode === 'live' ? <PointsHistory history={model.history} vouchers={model.vouchers} /> : <p role="status">{model.mode === 'loading' ? 'Loading points activity…' : 'Points activity is unavailable.'}</p>}
    </section>
  )
}

export default RewardsScreen

function MembershipTiers({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const gesture = useRef<{ id: number; y: number } | null>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const element = dialog.current
    element?.showModal()
    return () => { element?.close(); previous?.focus() }
  }, [])
  return createPortal(<dialog ref={dialog} className="membership-tiers-banner" aria-labelledby="membership-tiers-title"
    onCancel={event => { event.preventDefault(); onClose() }}
    onPointerDown={event => {
      if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
      gesture.current = { id: event.pointerId, y: event.clientY }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerUp={event => {
      if (gesture.current?.id !== event.pointerId) return
      const upward = gesture.current.y - event.clientY
      gesture.current = null
      event.currentTarget.releasePointerCapture(event.pointerId)
      if (upward >= 40) onClose()
    }}
    onPointerCancel={() => { gesture.current = null }} onLostPointerCapture={() => { gesture.current = null }}>
    <header><h2 id="membership-tiers-title">Your membership tiers</h2><button type="button" aria-label="Close membership tiers" onClick={onClose}>×</button></header>
    <p>Based on Hawker Points earned this year.</p>
    <ul>{TIERS.map(tier => <li key={tier.name}><TierIcon tier={tier.name} /><strong>{tier.name}</strong><span>{formatPoints(tier.min)} points</span></li>)}</ul>
    <p className="membership-tiers-hint">Swipe up to close</p>
  </dialog>, document.body)
}
