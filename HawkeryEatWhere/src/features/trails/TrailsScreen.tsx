// Trails tab (R1 to R11). Trail and challenge definitions are static seed data. The user's
// progress, badges and dining streak are owner reads, and every change goes through the
// trusted advanceChallengeTrailProgress Function. All rewards here are simulated.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AdvanceProgressResult, ProgressEvent } from '../../contract/featureInterfaces'
import { CHALLENGES, type Challenge } from './challengeSeed'
import { evaluateChallenge } from './evaluateChallenge'
import { filterTrails, type TrailFilters } from './filterTrails'
import { realTrailsStreakSeam } from './seams/trailsStreak'
import TrailDetails, { FeedbackLine, RewardText } from './TrailDetails'
import { STATUS_LABEL, badgeName, displayStatus, formatDate, type Feedback } from './trailsDisplay'
import { TRAILS, type Trail } from './trailSeed'
import {
  LOAD_TIMEOUT_MS,
  advanceProgress,
  loadTrailsProgress,
  newRequestId,
  withTimeout,
  type ChallengeProgress,
  type TrailStatus,
  type TrailsProgress,
} from './trailsService'
import '../../components/simulatedValue.css'
import './trails.css'

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ready', value: T }
type ScopedFeedback = Feedback & { scope: string }

const FILTER_FIELDS: { key: keyof TrailFilters, label: string }[] = [
  { key: 'theme', label: 'Theme' },
  { key: 'area', label: 'Area' },
  { key: 'distanceBand', label: 'Distance' },
  { key: 'difficulty', label: 'Difficulty' },
]

const HISTORY_GROUPS: { label: string, statuses: TrailStatus[] }[] = [
  { label: 'Active', statuses: ['active', 'paused'] },
  { label: 'Completed', statuses: ['completed'] },
  { label: 'Abandoned', statuses: ['abandoned'] },
  { label: 'Expired', statuses: ['expired'] },
]

const rewardPhrase = (reward: AdvanceProgressResult['rewardGranted']) =>
  reward.kind === 'points' ? ` You earned ${reward.points} bonus Hawker Points (simulated).`
  : reward.kind === 'badge' ? ` You earned the ${badgeName(reward.badgeId)} badge (simulated).`
  : ''

// Success text shown next to the action that caused it.
function successText(event: ProgressEvent, result: AdvanceProgressResult): string {
  switch (event.kind) {
    case 'trail_start': return 'Trail started. Check in at each stop to make progress.'
    case 'trail_transition':
      return event.to === 'paused' ? 'Trail paused. Your completed stops are kept.'
        : event.to === 'active' ? 'Trail resumed.'
        : 'Trail abandoned. You can now start another trail.'
    case 'stop_checkin':
      return result.completed ? `Trail completed!${rewardPhrase(result.rewardGranted)}` : 'Stop checked in.'
    case 'challenge_join': return 'Challenge joined. Qualifying activity now counts toward it.'
    default: return 'Progress recorded.'
  }
}

const eventScope = (event: ProgressEvent) => (event.kind === 'challenge_join' ? event.challengeId : 'trail')

function LoadNotice({ load, what, onRetry }: { load: Load<unknown>, what: string, onRetry: () => void }) {
  if (load.state === 'loading') return <p className="trails-note" role="status">Loading {what}…</p>
  if (load.state === 'error') {
    return (
      <div className="trails-error" role="alert">
        <p>Your {what} could not be loaded. Nothing shown here is current.</p>
        <button type="button" className="trails-secondary" onClick={onRetry}>Try again</button>
      </div>
    )
  }
  return null
}

function TrailsScreen() {
  const [progress, setProgress] = useState<Load<TrailsProgress>>({ state: 'loading' })
  const [streak, setStreak] = useState<Load<number>>({ state: 'loading' })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filters, setFilters] = useState<TrailFilters>({})
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<ScopedFeedback | null>(null)
  // Request IDs of unconfirmed actions, so a retry of the same action reuses its ID (R13 AC9).
  const pendingIds = useRef(new Map<string, string>())
  // Validity and expiry checks use the time of the last progress read.
  const [now, setNow] = useState(Date.now)

  // Each read is bounded, and a failure never leaves an earlier value on screen.
  const fetchProgress = useCallback(async () => {
    try {
      const value = await withTimeout(loadTrailsProgress(), LOAD_TIMEOUT_MS, 'timeout')
      setNow(Date.now())
      setProgress({ state: 'ready', value })
    } catch {
      setProgress({ state: 'error' })
    }
  }, [])

  const fetchStreak = useCallback(async () => {
    try {
      const { count } = await withTimeout(realTrailsStreakSeam.getStreak(), LOAD_TIMEOUT_MS, 'timeout')
      setStreak({ state: 'ready', value: count })
    } catch {
      setStreak({ state: 'error' })
    }
  }, [])

  const reloadProgress = () => { setProgress({ state: 'loading' }); return fetchProgress() }
  const reloadStreak = () => { setStreak({ state: 'loading' }); return fetchStreak() }

  useEffect(() => {
    void fetchProgress()
    void fetchStreak()
  }, [fetchProgress, fetchStreak])

  // Commits one action, then rereads progress so the screen shows the stored result.
  async function runAction(event: ProgressEvent) {
    const scope = eventScope(event)
    const key = JSON.stringify(event)
    const requestId = pendingIds.current.get(key) ?? newRequestId()
    pendingIds.current.set(key, requestId)
    setBusy(true)
    setFeedback(null)
    const outcome = await advanceProgress(event, requestId)
    if (outcome.ok) {
      pendingIds.current.delete(key)
      setFeedback({ scope, tone: 'success', text: successText(event, outcome.result) })
      await Promise.all([reloadProgress(), event.kind === 'stop_checkin' ? reloadStreak() : null])
    } else {
      setFeedback({
        scope,
        tone: 'error',
        text: outcome.error.message ?? 'The progress service is unavailable. Try again.',
      })
    }
    setBusy(false)
  }

  const data = progress.state === 'ready' ? progress.value : null
  const userTrails = useMemo(() => new Map((data?.trails ?? []).map((t) => [t.trailId, t])), [data])
  const openTrail = data?.trails.find((t) => t.status === 'active' || t.status === 'paused')
  const visibleTrails = useMemo(() => filterTrails(TRAILS, filters), [filters])
  const selected = TRAILS.find((t) => t.id === selectedId)

  if (selected) {
    return (
      <div className="trails">
        <TrailDetails
          trail={selected}
          userTrail={userTrails.get(selected.id)}
          openTrail={openTrail}
          now={now}
          busy={busy}
          ready={progress.state === 'ready'}
          feedback={feedback?.scope === 'trail' ? feedback : null}
          setFeedback={(f) => setFeedback(f && { ...f, scope: 'trail' })}
          onAction={runAction}
          onBack={() => { setSelectedId(null); setFeedback(null) }}
        />
        <LoadNotice load={progress} what="trail progress" onRetry={() => void reloadProgress()} />
      </div>
    )
  }

  const openDef = openTrail && TRAILS.find((t) => t.id === openTrail.trailId)

  return (
    <div className="trails">
      <h1 className="home-title">Trails</h1>
      <p className="trails-intro">Hawker Trails, challenges, badges and streaks. All rewards are simulated.</p>

      {openTrail && openDef && (
        <section className="trails-current" aria-labelledby="current-trail-title">
          <h2 id="current-trail-title" className="trails-subhead">Your current trail</h2>
          <TrailRow trail={openDef} status={displayStatus(openTrail, openDef, now)} done={openTrail.completedStopIds.length} onOpen={setSelectedId} />
        </section>
      )}

      <section aria-labelledby="browse-title">
        <h2 id="browse-title" className="trails-subhead">Browse trails</h2>
        <div className="trails-filters">
          {FILTER_FIELDS.map(({ key, label }) => (
            <label key={key} className="trails-filter">
              <span>{label}</span>
              <select value={filters[key] ?? ''} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
                <option value="">Any</option>
                {[...new Set(TRAILS.map((t) => t[key]))].map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          ))}
          <button type="button" className="trails-quiet" onClick={() => setFilters({})} disabled={Object.values(filters).every((v) => !v)}>
            Clear filters
          </button>
        </div>
        {visibleTrails.length === 0
          ? <p className="trails-note" role="status">No trails match these filters. Clear a filter to see more.</p>
          : (
            <ul className="trails-list">
              {visibleTrails.map((trail) => {
                const mine = userTrails.get(trail.id)
                return (
                  <li key={trail.id}>
                    <TrailRow trail={trail} status={mine ? displayStatus(mine, trail, now) : null} done={mine?.completedStopIds.length ?? 0} onOpen={setSelectedId} />
                  </li>
                )
              })}
            </ul>
          )}
      </section>

      <section aria-labelledby="challenges-title">
        <h2 id="challenges-title" className="trails-subhead">Challenges</h2>
        <LoadNotice load={progress} what="challenge progress" onRetry={() => void reloadProgress()} />
        {data && (
          <ul className="trails-list">
            {CHALLENGES.map((challenge) => (
              <li key={challenge.id}>
                <ChallengeItem
                  challenge={challenge}
                  progress={data.challenges.find((c) => c.challengeId === challenge.id)}
                  now={now}
                  busy={busy}
                  feedback={feedback?.scope === challenge.id ? feedback : null}
                  onJoin={() => void runAction({ kind: 'challenge_join', challengeId: challenge.id })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="badges-title">
        <h2 id="badges-title" className="trails-subhead">Badges and dining streak</h2>
        <LoadNotice load={streak} what="dining streak" onRetry={() => void reloadStreak()} />
        {streak.state === 'ready' && (
          <p className="trails-streak">
            {streak.value > 0
              ? <><strong>{streak.value}</strong> day dining streak</>
              : 'No active dining streak. A simulated purchase or trail check-in starts one.'}
          </p>
        )}
        <LoadNotice load={progress} what="badges" onRetry={() => void reloadProgress()} />
        {data && (data.badgeIds.length === 0
          ? <p className="trails-note">No badges earned yet. Complete a trail or challenge to earn one.</p>
          : (
            <ul className="trails-badges" aria-label="Earned badges">
              {data.badgeIds.map((id) => (
                <li key={id}><span aria-hidden="true">★</span> {badgeName(id)} <span className="trails-meta">Earned</span></li>
              ))}
            </ul>
          ))}
      </section>

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="trails-subhead">Trail history</h2>
        <LoadNotice load={progress} what="trail history" onRetry={() => void reloadProgress()} />
        {data && HISTORY_GROUPS.map((group) => {
          const entries = data.trails.flatMap((ut) => {
            const def = TRAILS.find((t) => t.id === ut.trailId)
            return def && group.statuses.includes(displayStatus(ut, def, now)) ? [{ ut, def }] : []
          })
          return (
            <div key={group.label} className="trails-history-group">
              <h3>{group.label}</h3>
              {entries.length === 0
                ? <p className="trails-note">None</p>
                : (
                  <ul className="trails-list">
                    {entries.map(({ ut, def }) => (
                      <li key={def.id}>
                        <TrailRow trail={def} status={displayStatus(ut, def, now)} done={ut.completedStopIds.length} onOpen={setSelectedId} />
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          )
        })}
      </section>
    </div>
  )
}

// One trail summary that opens its details. Status is text, not colour alone.
function TrailRow({ trail, status, done, onOpen }: { trail: Trail, status: TrailStatus | null, done: number, onOpen: (id: string) => void }) {
  return (
    <button type="button" className="trails-row" onClick={() => onOpen(trail.id)}>
      <span className="trails-row-title">{trail.name}</span>
      <span>{trail.objective}</span>
      <span className="trails-meta">{trail.theme} · {trail.area} · {trail.distanceBand} · {trail.difficulty}</span>
      <span className="trails-meta">Valid {formatDate(trail.validityStartMs)} to {formatDate(trail.validityEndMs)}</span>
      {status && (
        <span className="trails-progress-line">
          <span className={`trails-status is-${status}`}>{STATUS_LABEL[status]}</span>
          {done} of {trail.stops.length} stops
        </span>
      )}
    </button>
  )
}

type ChallengeItemProps = {
  challenge: Challenge,
  progress: ChallengeProgress | undefined,
  now: number,
  busy: boolean,
  feedback: Feedback | null,
  onJoin: () => void,
}

// One challenge as a native disclosure. Opening it shows criteria, progress, expiry and reward (R9 AC2).
function ChallengeItem({ challenge, progress, now, busy, feedback, onJoin }: ChallengeItemProps) {
  const count = progress?.progress ?? 0
  const evaluation = evaluateChallenge(count, challenge.criteria.target, challenge.expiryMs, now)
  const status =
    progress?.status === 'completed' ? 'Completed'
    : progress?.status === 'expired' || evaluation.expired ? 'Expired'
    : progress ? 'In progress'
    : challenge.requiresJoining ? 'Not joined'
    : 'Open to everyone'
  const canJoin = challenge.requiresJoining && !progress && !evaluation.expired

  return (
    <details className="trails-challenge" open={feedback !== null || undefined}>
      <summary>
        <span className="trails-row-title">{challenge.objective}</span>
        <span className="trails-meta">{status} · {Math.min(count, challenge.criteria.target)} of {challenge.criteria.target}</span>
      </summary>
      <div className="trails-challenge-body">
        <p>
          {challenge.criteria.activity === 'centre_visit'
            ? 'Counts each new trail stop check-in. Start a trail above, open it, and check in at its stops.'
            : 'Counts each simulated purchase made in Scan QR.'}
        </p>
        <progress className="trails-progress" max={challenge.criteria.target} value={Math.min(count, challenge.criteria.target)} aria-label="Challenge progress" />
        <p className="trails-meta">Ends {formatDate(challenge.expiryMs)}</p>
        <p>Reward: <RewardText reward={challenge.reward} /></p>
        <FeedbackLine feedback={feedback} />
        {canJoin && (
          <button type="button" className="trails-primary" disabled={busy} onClick={onJoin}>
            {busy ? 'Joining…' : 'Join challenge'}
          </button>
        )}
        {challenge.requiresJoining && progress && status === 'In progress' && <p className="trails-note">You have joined this challenge.</p>}
      </div>
    </details>
  )
}

export default TrailsScreen
