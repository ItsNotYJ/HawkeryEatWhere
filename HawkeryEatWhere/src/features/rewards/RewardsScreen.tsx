import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import SimulatedValue from '../../components/SimulatedValue'
import {
  BADGES,
  CATALOGUE,
  CATEGORIES,
  STREAK,
  tierFor,
  type Reward,
  type VoucherStatus,
} from './rewardsData'
import {
  getModel,
  initRewards,
  retryRewards,
  redeemReward,
  subscribe,
  type RedeemOutcome,
} from './rewardsStore'
import './rewards.css'

// Rewards feature screen. Three sections map to the reward use cases.
// Rewards covers Browse Rewards (UC-32), View Reward Details (UC-26) and Redeem (UC-33).
// Wallet covers Manage Reward Wallet (UC-28).
// Points covers View Hawker Points (UC-27) and View Badges and Streaks (UC-29).
// All values are simulated. Redemption commits through the Cross Feature Contract.

type Section = 'Rewards' | 'Wallet' | 'Points'
const SECTIONS: readonly Section[] = ['Rewards', 'Wallet', 'Points']

const formatPoints = (n: number) => n.toLocaleString()

const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

type RedeemFailReason = Exclude<(RedeemOutcome & { ok: false })['reason'], 'guest'>

const REDEEM_MESSAGES: Record<RedeemFailReason, string> = {
  conflict: 'You do not have enough Hawker Points for this reward.',
  validation: 'This reward could not be redeemed. Please try again.',
  unauthenticated: 'Please sign in to redeem rewards.',
  internal: 'The rewards service is unavailable right now. Please try again later.',
  missing_request_id: 'This reward could not be redeemed. Please try again.',
}

function RewardsScreen() {
  const model = useSyncExternalStore(subscribe, getModel)
  const [section, setSection] = useState<Section>('Rewards')

  useEffect(() => {
    void initRewards()
  }, [])

  return (
    <div className="rewards">
      {/* Points balance banner, shown on every section (UC-27 summary). */}
      <header className="rewards-banner">
        <div>
          <p className="rewards-banner-label">Hawker Points</p>
          <p className="rewards-banner-value">
            {model.mode === 'live' ? formatPoints(model.pointsBalance) : '—'}
            <span className="rewards-banner-unit"> pts</span>
          </p>
        </div>
        <span className="rewards-tier">{tierFor(model.pointsBalance).current.name}</span>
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
        {section === 'Rewards' && <BrowseRewards />}
        {section === 'Wallet' && <WalletView />}
        {section === 'Points' && <PointsView />}
      </div>
    </div>
  )
}

// Browse Rewards (UC-32), with the detail and redeem sheet (UC-26, UC-33).

function BrowseRewards() {
  const model = useSyncExternalStore(subscribe, getModel)
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>('All')
  const [selected, setSelected] = useState<Reward | null>(null)

  const rewards = useMemo(
    () => (filter === 'All' ? CATALOGUE : CATALOGUE.filter((r) => r.category === filter)),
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
                <button type="button" className="reward-card" onClick={() => setSelected(reward)}>
                  <span className="reward-card-main">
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
                    {!reward.available ? 'Unavailable' : affordable ? 'Redeemable' : 'Not enough points'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {selected && <RewardSheet reward={selected} onClose={() => setSelected(null)} />}
    </section>
  )
}

// Reward detail and redemption confirmation (UC-26 then UC-33).
function RewardSheet({ reward, onClose }: { reward: Reward; onClose: () => void }) {
  const model = useSyncExternalStore(subscribe, getModel)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RedeemOutcome | null>(null)

  const affordable = model.pointsBalance >= reward.costPoints
  const canRedeem = reward.available && affordable && model.mode === 'live' && !busy

  async function onRedeem() {
    setBusy(true)
    const outcome = await redeemReward(reward)
    setResult(outcome)
    setBusy(false)
  }

  // Rendered through a portal to document.body, so the sheet escapes the animated
  // page wrapper stacking context and overlays the bottom navbar instead of sitting under it.
  return createPortal(
    <div className="rewards-sheet-backdrop" role="presentation" onClick={onClose}>
      <div
        className="rewards-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reward-sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="rewards-sheet-close" aria-label="Close" onClick={onClose}>
          ✕
        </button>

        {result?.ok ? (
          // Redemption success, the UC-33 post condition.
          <div className="rewards-success">
            <p className="rewards-success-emoji" aria-hidden="true">🎉</p>
            <h2 id="reward-sheet-title">Reward redeemed</h2>
            <p>
              Your voucher for <strong>{reward.title}</strong> has been added to your Reward Wallet.
            </p>
            <p className="rewards-success-id">Voucher {result.voucher.voucherId}</p>
            <button type="button" className="rewards-primary" onClick={onClose}>
              Done
            </button>
          </div>
        ) : (
          <>
            <h2 id="reward-sheet-title">{reward.title}</h2>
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
                    <SimulatedValue cents={reward.faceValueCents} />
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
            <p
              className={`rewards-eligibility rewards-eligibility--${
                canRedeem ? 'ok' : 'blocked'
              }`}
            >
              {!reward.available
                ? 'This reward is currently unavailable.'
                : model.mode !== 'live'
                  ? 'Sign in to redeem this reward.'
                  : affordable
                    ? 'You are eligible to redeem this reward.'
                    : `You need ${formatPoints(reward.costPoints - model.pointsBalance)} more points.`}
            </p>

            {result && !result.ok && result.reason !== 'guest' && (
              <p className="rewards-error" role="alert">
                {REDEEM_MESSAGES[result.reason]}
              </p>
            )}

            <button
              type="button"
              className="rewards-primary"
              disabled={!canRedeem}
              onClick={onRedeem}
            >
              {busy ? 'Redeeming…' : `Redeem for ${formatPoints(reward.costPoints)} pts`}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}

// Manage Reward Wallet (UC-28).

const WALLET_FILTERS: readonly ('all' | VoucherStatus)[] = ['all', 'available', 'used', 'expired']

function WalletView() {
  const model = useSyncExternalStore(subscribe, getModel)
  const [status, setStatus] = useState<(typeof WALLET_FILTERS)[number]>('all')

  const vouchers = useMemo(
    () => (status === 'all' ? model.vouchers : model.vouchers.filter((v) => v.status === status)),
    [model.vouchers, status],
  )

  return (
    <section aria-label="Reward wallet">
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

      {vouchers.length === 0 ? (
        <p className="rewards-empty">
          {model.vouchers.length === 0
            ? 'Your reward wallet is empty. Redeem a reward to get started.'
            : 'No vouchers match this filter.'}
        </p>
      ) : (
        <ul className="rewards-list">
          {vouchers.map((v) => (
            <li key={v.voucherId}>
              <div className={`voucher-card voucher-card--${v.status}`}>
                <div className="voucher-card-main">
                  <span className="voucher-card-title">{v.title}</span>
                  {v.faceValueCents !== undefined && (
                    <span className="voucher-card-value">
                      <SimulatedValue cents={v.faceValueCents} />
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
              </div>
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
  const progress = tierFor(model.pointsBalance)

  return (
    <section aria-label="Hawker Points, badges and streaks">
      {/* Tier progress (UC-27). */}
      <div className="rewards-panel">
        <div className="tier-head">
          <span className="tier-current">{progress.current.name}</span>
          {progress.next && <span className="tier-next">Next: {progress.next.name}</span>}
        </div>
        <div
          className="tier-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.fraction * 100)}
        >
          <span className="tier-bar-fill" style={{ width: `${progress.fraction * 100}%` }} />
        </div>
        <p className="tier-hint">
          {progress.next
            ? `${formatPoints(progress.pointsToNext)} points to ${progress.next.name}`
            : 'You have reached the highest tier.'}
        </p>
      </div>

      {/* Dining streak (UC-29). */}
      <div className="rewards-panel streak-panel">
        <div className="streak-figure">
          <span className="streak-count">{model.mode === 'loading' ? '—' : STREAK.current}</span>
          <span className="streak-unit">day streak</span>
        </div>
        <div className="streak-detail">
          <p className="streak-best">Best: {STREAK.best} days</p>
          <p className="streak-hint">{STREAK.qualifyingAction}</p>
        </div>
      </div>

      {/* Badges (UC-29). */}
      <h3 className="rewards-subhead">Badges</h3>
      <ul className="badge-grid">
        {BADGES.map((b) => (
          <li key={b.id} className={`badge${b.earned ? '' : ' is-locked'}`}>
            <span className="badge-emoji" aria-hidden="true">{b.emoji}</span>
            <span className="badge-name">{b.name}</span>
            <span className="badge-desc">{b.description}</span>
            <span className="badge-state">{b.earned ? 'Earned' : 'Locked'}</span>
          </li>
        ))}
      </ul>

      {/* Points history (UC-27). */}
      <h3 className="rewards-subhead">Points history</h3>
      {model.history.length === 0 ? (
        <p className="rewards-empty">No points activity yet.</p>
      ) : (
        <ul className="history-list">
          {model.history.map((h) => (
            <li key={h.id} className="history-row">
              <span className="history-reason">{h.reason}</span>
              <span className="history-date">{formatDate(h.at)}</span>
              <span className={`history-delta${h.delta < 0 ? ' is-spent' : ' is-earned'}`}>
                {h.delta < 0 ? '' : '+'}
                {formatPoints(h.delta)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default RewardsScreen
