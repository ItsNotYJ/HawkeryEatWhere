// Trails tab (R1 to R11). Trails use static seed data and challenges use the Firestore catalogue. The user's
// progress, badges and dining streak are owner reads, and every change goes through the
// trusted advanceChallengeTrailProgress Function. All rewards here are simulated.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AdvanceProgressResult, ProgressEvent } from '../../contract/featureInterfaces'
import { BADGES, type Challenge } from './challengeSeed'
import { filterTrails, sortTrailsByLocation, type TrailFilters } from './filterTrails'
import { realTrailsStreakSeam } from './seams/trailsStreak'
import TrailDetails, { FeedbackLine, RewardText } from './TrailDetails'
import { STATUS_LABEL, badgeName, challengeStatus, displayStatus, formatDate, type Feedback } from './trailsDisplay'
import { TRAILS, TRAIL_REGIONS, type Trail } from './trailSeed'
import {
  LOAD_TIMEOUT_MS,
  advanceProgress,
  loadTrailsProgress,
  newRequestId,
  progressLoadError,
  withTimeout,
  type ChallengeProgress,
  type TrailStatus,
  type TrailsProgress,
} from './trailsService'
import '../../components/simulatedValue.css'
import './trails.css'
import { trailArtwork } from './trailArtwork'
import BadgeArtwork from './BadgeArtwork'
import { trailTotalPoints } from './trailRewards'
import { requestDeviceLocation } from '../search/locationSession'
import { haversineMeters, type LatLng } from './withinRadius'

type Load<T> = { state: 'loading' } | { state: 'error', message?: string } | { state: 'ready', value: T }
type ScopedFeedback = Feedback & { scope: string }

const FILTER_FIELDS: { key: keyof TrailFilters, label: string }[] = [
  { key: 'theme', label: 'Theme' },
  { key: 'distanceBand', label: 'Distance' },
]

const BANNERS = {
  Explore: { label: 'Your food adventure', title: 'A new trail awaits.', description: 'Check in, discover, and collect rewards.' },
  Challenges: { label: 'Your next challenge', title: 'Small quests. Big shiok.', description: 'Turn everyday visits into rewarding milestones.' },
  Badges: { label: 'Your achievement collection', title: 'Make every visit count.', description: 'Collect badges and keep your dining streak going.' },
  History: { label: 'Your trail story', title: 'Look how far you’ve come.', description: 'Revisit the adventures and milestones you’ve collected.' },
} as const

const VIEWS = ['Explore', 'Challenges', 'Badges', 'History'] as const

const HISTORY_GROUPS: { label: string, statuses: TrailStatus[] }[] = [
  { label: 'Completed', statuses: ['completed'] },
  { label: 'Abandoned', statuses: ['abandoned'] },
  { label: 'Expired', statuses: ['expired'] },
]

const rewardPhrase = (reward: AdvanceProgressResult['rewardGranted']) =>
  reward.kind === 'points' ? ` You earned ${reward.points} bonus Hawker Points.`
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
      return `${result.completed ? 'Trail completed!' : 'Stop checked in.'}${result.stopPointsGranted ? ` You earned ${result.stopPointsGranted} Hawker Points.` : ''}${rewardPhrase(result.rewardGranted)}`
    case 'challenge_join': return 'Challenge joined.'
    case 'challenge_leave': return 'Challenge left.'
    default: return 'Progress recorded.'
  }
}

const eventScope = (event: ProgressEvent) => (event.kind === 'challenge_join' || event.kind === 'challenge_leave' ? event.challengeId : 'trail')

function LoadNotice({ load, what, onRetry }: { load: Load<unknown>, what: string, onRetry: () => void }) {
  if (load.state === 'loading') return <p className="trails-note" role="status">Loading {what}…</p>
  if (load.state === 'error') {
    return (
      <div className="trails-error" role="alert">
        <p>Your {what} could not be loaded. {load.message ?? 'Try again to see your latest progress.'}</p>
        <button type="button" className="trails-secondary" onClick={onRetry}>Try again</button>
      </div>
    )
  }
  return null
}

function TrailsScreen({ initialView = 'Explore' }: { initialView?: 'Explore' | 'Challenges' }) {
  const [progress, setProgress] = useState<Load<TrailsProgress>>({ state: 'loading' })
  const [streak, setStreak] = useState<Load<number>>({ state: 'loading' })
  const [view, setView] = useState<(typeof VIEWS)[number]>(initialView)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filters, setFilters] = useState<TrailFilters>({})
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [origin, setOrigin] = useState<LatLng | null>(null)
  const [locating, setLocating] = useState(false)
  const [locationNotice, setLocationNotice] = useState('')
  const locationRequest = useRef(0)
  const [busy, setBusy] = useState(false)
  const [pendingChallenge, setPendingChallenge] = useState<{ id: string; action: 'join' | 'leave' } | null>(null)
  const [feedback, setFeedback] = useState<ScopedFeedback | null>(null)
  // Request IDs of unconfirmed actions, so a retry of the same action reuses its ID (R13 AC9).
  const pendingIds = useRef(new Map<string, string>())
  // Validity and expiry checks use the time of the last progress read.
  const [now, setNow] = useState(Date.now)

  // Each read is bounded, and a failure never leaves an earlier value on screen.
  const fetchProgress = useCallback(() => loadTrailsProgress().then(value => {
    setNow(Date.now())
    setProgress({ state: 'ready', value })
  }, error => {
    setProgress({ state: 'error', message: progressLoadError(error) })
  }), [])

  const fetchStreak = useCallback(() => withTimeout(realTrailsStreakSeam.getStreak(), LOAD_TIMEOUT_MS, 'timeout').then(({ count }) => {
    setStreak({ state: 'ready', value: count })
  }, error => {
    setStreak({ state: 'error', message: progressLoadError(error) })
  }), [])

  const reloadProgress = () => { setProgress({ state: 'loading' }); return fetchProgress() }
  const reloadStreak = () => { setStreak({ state: 'loading' }); return fetchStreak() }

  useEffect(() => {
    void fetchProgress()
    void fetchStreak()
  }, [fetchProgress, fetchStreak])

  const locate = useCallback(async () => {
    const request = ++locationRequest.current
    setLocating(true)
    const location = await requestDeviceLocation().catch(() => null)
    if (request !== locationRequest.current) return
    setOrigin(location)
    setLocating(false)
    setLocationNotice(location ? '' : 'Location is unavailable. Trails remain in their default order.')
  }, [])

  // Read location automatically only when permission was already granted. Other users keep catalogue order.
  useEffect(() => {
    let active = true
    let permission: PermissionStatus | undefined
    const cancelLocation = () => { locationRequest.current++ }
    const changed = () => {
      if (permission?.state === 'granted') void locate()
      else { locationRequest.current++; setOrigin(null); setLocating(false) }
    }
    void navigator.permissions?.query({ name: 'geolocation' }).then(status => {
      if (!active) return
      permission = status
      permission.addEventListener('change', changed)
      if (status.state === 'granted') void locate()
    }).catch(() => {})
    return () => { active = false; cancelLocation(); permission?.removeEventListener('change', changed) }
  }, [locate])

  // Commits one action, then rereads progress so the screen shows the stored result.
  async function runAction(event: ProgressEvent) {
    const scope = eventScope(event)
    const key = JSON.stringify(event)
    const requestId = pendingIds.current.get(key) ?? newRequestId()
    pendingIds.current.set(key, requestId)
    setBusy(true)
    if (event.kind === 'challenge_join' || event.kind === 'challenge_leave') {
      setPendingChallenge({ id: event.challengeId, action: event.kind === 'challenge_join' ? 'join' : 'leave' })
    }
    setFeedback(null)
    const outcome = await advanceProgress(event, requestId)
    if (outcome.ok) {
      pendingIds.current.delete(key)
      setFeedback({ scope, tone: 'success', text: successText(event, outcome.result) })
      await Promise.all([reloadProgress(), event.kind === 'stop_checkin' ? reloadStreak() : null])
      if (event.kind === 'challenge_join') setView('Challenges')
      if (event.kind === 'challenge_leave') setView('Challenges')
    } else {
      setFeedback({
        scope,
        tone: 'error',
        text: outcome.error.message ?? 'The progress service is unavailable. Try again.',
      })
    }
    setBusy(false)
    setPendingChallenge(null)
    return outcome.ok
  }

  const data = progress.state === 'ready' ? progress.value : null
  const badges = [...BADGES, ...[...new Set(data?.badgeIds ?? [])]
    .filter(id => !BADGES.some(badge => badge.id === id))
    .map(id => ({ id, name: badgeName(id), description: 'A reward for your hawker adventures.' }))]
  const earnedBadges = badges.filter(badge => data?.badgeIds.includes(badge.id)).length
  const userTrails = useMemo(() => new Map((data?.trails ?? []).map((t) => [t.trailId, t])), [data])
  const openTrail = data?.trails.find(t => {
    const definition = TRAILS.find(def => def.id === t.trailId)
    return definition && ['active', 'paused'].includes(displayStatus(t, definition, now))
  })
  const visibleTrails = useMemo(() => sortTrailsByLocation(filterTrails(TRAILS, filters).filter(trail => trail.id !== openTrail?.trailId && userTrails.get(trail.id)?.status !== 'completed'), origin, now), [filters, origin, now, openTrail?.trailId, userTrails])
  const sectionLoad = (key: 'trails' | 'challenges' | 'badges'): Load<TrailsProgress> =>
    data?.unavailable?.[key] ? { state: 'error', message: data.unavailable[key] } : progress
  const trailsReady = sectionLoad('trails').state === 'ready'
  const challengesReady = sectionLoad('challenges').state === 'ready'
  const badgesReady = sectionLoad('badges').state === 'ready'
  const selected = TRAILS.find((t) => t.id === selectedId)

  const challenges = data?.challengeDefinitions ?? []
  const availableChallenges = challenges.filter(challenge => {
    const status = challengeStatus(data?.challenges.find(item => item.challengeId === challenge.id), challenge, now)
    return (status === 'available' || status === 'abandoned') && now <= challenge.expiryMs
  })
  const activeChallenges = challenges.filter(challenge => challengeStatus(
    data?.challenges.find(item => item.challengeId === challenge.id), challenge, now,
  ) === 'active')

  const challengeCard = (challenge: Challenge) => <ChallengeItem challenge={challenge}
    progress={data?.challenges.find(item => item.challengeId === challenge.id)} now={now} busy={busy} ready={challengesReady}
    pending={pendingChallenge?.id === challenge.id ? pendingChallenge.action : null}
    feedback={feedback?.scope === challenge.id ? feedback : null}
    onJoin={() => void runAction({ kind: 'challenge_join', challengeId: challenge.id })}
    onLeave={() => void runAction({ kind: 'challenge_leave', challengeId: challenge.id })} />

  const openDef = openTrail && TRAILS.find((t) => t.id === openTrail.trailId)

  return (
    <div className={`trails${view === 'Explore' ? ' is-explore' : ''}`}>
      <header className="trails-passport">
        <div className="trails-passport-copy">
          <div><span>{BANNERS[view].label}</span><h1>{BANNERS[view].title}</h1><p>{BANNERS[view].description}</p></div>
          <TrailIcon kind={view === 'Badges' ? 'badge' : 'route'} />
        </div>
        <dl className="trails-stats" aria-label="Your trail achievements">
          <div><dt>Trails completed</dt><dd>{trailsReady ? data!.trails.filter(t => t.status === 'completed').length : '—'}</dd></div>
          <div><dt>Stops checked in</dt><dd>{trailsReady ? data!.trails.reduce((total, t) => total + t.completedStopIds.length, 0) : '—'}</dd></div>
          <div><dt>Badges earned</dt><dd>{badgesReady ? data!.badgeIds.length : '—'}</dd></div>
        </dl>
      </header>

      <nav className="trails-views" aria-label="Trail sections">
        {VIEWS.map(item => <button key={item} type="button" aria-current={view === item ? 'page' : undefined}
          onClick={() => setView(item)}>{item}</button>)}
      </nav>

      {view === 'Explore' && <>
        <LoadNotice load={sectionLoad('trails')} what="trail progress" onRetry={() => void reloadProgress()} />
        {openTrail && openDef && (
          <section className="trails-current" aria-labelledby="current-trail-title">
            <div className="trails-section-heading"><h2 id="current-trail-title" className="trails-subhead">Your current trail</h2><span>Keep going!</span></div>
            <TrailRow trail={openDef} status={displayStatus(openTrail, openDef, now)} completedStopIds={openTrail.completedStopIds} now={now} origin={origin} onOpen={setSelectedId} />
          </section>
        )}
        <section aria-labelledby="browse-title">
          <div className="trails-section-heading trails-browse-heading">
            <h2 id="browse-title" className="trails-subhead">Find your next trail</h2>
            <span>{visibleTrails.length} trails</span>
            <button type="button" className="trails-filter-toggle" aria-label="Trail filters" aria-expanded={filtersOpen} aria-controls="trail-filters"
              data-active={Object.values(filters).some(Boolean)} onClick={() => setFiltersOpen(!filtersOpen)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            </button>
          </div>
          <div className="trails-filter-reveal" inert={!filtersOpen} aria-hidden={!filtersOpen}>
            <div id="trail-filters" className="trails-filter-bar">
              <div className="trails-filter-chips" role="group" aria-label="Region">
                {['', ...TRAIL_REGIONS].map(region => <button key={region} type="button" className="trails-filter-chip trails-region" data-region={region || undefined}
                  aria-pressed={(filters.area ?? '') === region} onClick={() => setFilters({ ...filters, area: region })}>{region || 'All regions'}</button>)}
              </div>
              <div className="trails-filter-chips" role="group" aria-label="Difficulty">
                {['', 'Easy', 'Moderate', 'Hard'].map(level => <button key={level} type="button" className="trails-filter-chip trails-difficulty" data-difficulty={level || undefined}
                  aria-pressed={(filters.difficulty ?? '') === level} onClick={() => setFilters({ ...filters, difficulty: level })}>{level || 'Any difficulty'}</button>)}
              </div>
              <div className="trails-filter-tools">
                <div className="trails-filters">
                  {FILTER_FIELDS.map(({ key, label }) => <label key={key} className="trails-filter">
                    <span>{label}</span>
                    <select value={filters[key] ?? ''} onChange={e => setFilters({ ...filters, [key]: e.target.value })}>
                      <option value="">Any {label.toLowerCase()}</option>
                      {[...new Set(TRAILS.map(t => t[key]))].map(value => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>)}
                </div>
                <button type="button" className="trails-quiet" onClick={() => setFilters({})} disabled={Object.values(filters).every(v => !v)}>Clear filters</button>
              </div>
            </div>
          </div>
          <div className="trails-sort-order">
            <span>{origin ? 'Sorted by Nearest trail stop' : 'Default order'}</span>
            <button type="button" className="trails-quiet trails-location" disabled={locating} aria-busy={locating} onClick={() => void locate()}>
              {origin ? 'Refresh location' : 'Use my location'}
              {locating && <span className="trails-button-spinner" aria-hidden="true" />}
            </button>
          </div>
          {locationNotice && <p className="trails-section-intro" role="status">{locationNotice}</p>}
          {visibleTrails.length === 0
            ? <p className="trails-empty" role="status">No trails match these filters. Clear a filter to see more.</p>
            : <ul className="trails-list">{visibleTrails.map((trail) => {
              const mine = userTrails.get(trail.id)
              return <li key={trail.id}><TrailRow trail={trail} status={mine ? displayStatus(mine, trail, now) : null} completedStopIds={mine?.completedStopIds ?? []} now={now} origin={origin} onOpen={setSelectedId} /></li>
            })}</ul>}
        </section>
      </>}

      {view === 'Challenges' && <section aria-labelledby="challenges-title">
        <section className="trails-history-active" aria-labelledby="active-challenges-title">
          <h2 id="active-challenges-title" className="trails-subhead">Your active challenges</h2>
          <LoadNotice load={sectionLoad('challenges')} what="challenge progress" onRetry={() => void reloadProgress()} />
          {challengesReady && (activeChallenges.length
            ? <ul className="trails-list">{activeChallenges.map(challenge => <li key={challenge.id}>{challengeCard(challenge)}</li>)}</ul>
            : <p className="trails-note">No active challenges. Choose your next quest below.</p>)}
        </section>

        <div className="trails-section-heading">
          <h2 id="challenges-title" className="trails-subhead">Find your next quest</h2>
          {challengesReady && <span>{availableChallenges.length} to join</span>}
        </div>
        <p className="trails-section-intro">Choose your next challenge. Revisit past achievements in History.</p>
        {challengesReady && <>
          <ul className="trails-list">{availableChallenges.map(challenge => <li key={challenge.id}>{challengeCard(challenge)}</li>)}</ul>
          {!availableChallenges.length && <p className="trails-empty">No new challenges this month! Look forward to more coming soon!</p>}
        </>}
      </section>}

      {view === 'Badges' && <section aria-labelledby="badges-title">
        <h2 id="badges-title" className="trails-subhead">Your little hall of fame</h2>
        <p className="trails-section-intro">Collect memories, earn badges, and keep the good food going.</p>
        <LoadNotice load={streak} what="dining streak" onRetry={() => void reloadStreak()} />
        {streak.state === 'ready' && <div className="trails-streak">
          <TrailIcon kind="flame" /><div><strong>{streak.value}</strong> <span>day dining streak</span>
            <p>{streak.value > 0 ? 'Keep it going with your next qualifying activity.' : 'No active dining streak. A simulated purchase or trail check-in starts one.'}</p>
            <p className="trails-meta">Complete a qualifying activity within 24 hours to continue your streak.</p>
          </div>
        </div>}
        <h3 className="trails-subhead">Badge collection</h3>
        <LoadNotice load={sectionLoad('badges')} what="badges" onRetry={() => void reloadProgress()} />
        {badgesReady && <>
          <div className="trails-collection-progress">
            <div><span>Your hawker passport</span><strong>{earnedBadges} of {badges.length} collected</strong></div>
            <progress aria-label="Badge collection progress" value={earnedBadges} max={badges.length} />
            <p>Every badge tells a shiok story. Which one will you earn next?</p>
          </div>
          <ul className="trails-badges" aria-label="Badge collection">
            {badges.map((badge, index) => {
              const earned = data!.badgeIds.includes(badge.id)
              return <li key={badge.id} className={earned ? 'is-earned' : 'is-locked'}>
                <span className="trails-badge-number">No. {String(index + 1).padStart(2, '0')}</span>
                <BadgeArtwork id={badge.id} />
                <strong>{badge.name}</strong><p>{badge.description}</p>
                <span className="trails-badge-state"><span aria-hidden="true">{earned ? '✓' : '◇'}</span> {earned ? 'Earned' : 'Locked'}</span>
              </li>
            })}
          </ul>
        </>}
      </section>}

      {view === 'History' && <section aria-labelledby="history-title">
        <h2 id="history-title" className="trails-subhead">Your adventure story</h2>
        <p className="trails-section-intro">Keep your adventures going, then revisit the chapters you have finished.</p>
        <LoadNotice load={sectionLoad('trails')} what="trail history" onRetry={() => void reloadProgress()} />
        <LoadNotice load={sectionLoad('challenges')} what="challenge history" onRetry={() => void reloadProgress()} />
        <details className="trails-history-container" aria-labelledby="history-trails-title">
          <summary><h3 id="history-trails-title">Trail History</h3><span className="trails-history-chevron" aria-hidden="true">⌄</span></summary>
          <div className="trails-history-archive">
          {trailsReady && (data!.trails.length === 0
            ? <div className="trails-empty"><TrailIcon kind="route" /><h4>Your first chapter is waiting</h4><p>No trail history yet. Pick a trail and start exploring.</p><button type="button" className="trails-primary" onClick={() => setView('Explore')}>Find a trail</button></div>
            : HISTORY_GROUPS.map(group => {
              const entries = data!.trails.flatMap(ut => {
                const def = TRAILS.find(t => t.id === ut.trailId)
                return def && group.statuses.includes(displayStatus(ut, def, now)) ? [{ ut, def }] : []
              })
              return <details key={group.label} className="trails-history-group">
                <summary><h4>{group.label} <span>{entries.length}</span></h4><span className="trails-history-chevron" aria-hidden="true">⌄</span></summary>
                <div className="trails-history-body">{entries.length === 0 ? <p className="trails-note">No {group.label.toLowerCase()} trails.</p>
                  : <ul className="trails-list">{entries.map(({ ut, def }) => <li key={def.id}><TrailRow trail={def} status={displayStatus(ut, def, now)} completedStopIds={ut.completedStopIds} now={now} origin={origin} onOpen={setSelectedId} /></li>)}</ul>}</div>
              </details>
            }))}
          </div>
        </details>
        <details className="trails-history-container" aria-labelledby="history-challenges-title">
          <summary><h3 id="history-challenges-title">Challenge History</h3><span className="trails-history-chevron" aria-hidden="true">⌄</span></summary>
          <div className="trails-history-archive">
          {challengesReady && HISTORY_GROUPS.map(group => {
            const entries = challenges.filter(challenge => group.statuses.some(status => status === challengeStatus(
              data!.challenges.find(item => item.challengeId === challenge.id), challenge, now,
            )))
            return <details key={group.label} className="trails-history-group">
              <summary><h4>{group.label} <span>{entries.length}</span></h4><span className="trails-history-chevron" aria-hidden="true">⌄</span></summary>
              <div className="trails-history-body">{entries.length === 0 ? <p className="trails-note">No {group.label.toLowerCase()} challenges.</p>
                : <ul className="trails-list">{entries.map(challenge => <li key={challenge.id}>{challengeCard(challenge)}</li>)}</ul>}</div>
            </details>
          })}
          </div>
        </details>
      </section>}
      {selected && <TrailDetails
        key={selected.id}
        trail={selected}
        userTrail={userTrails.get(selected.id)}
        openTrail={openTrail}
        now={now}
        busy={busy}
        ready={trailsReady}
        feedback={feedback?.scope === 'trail' ? feedback : null}
        setFeedback={f => setFeedback(f && { ...f, scope: 'trail' })}
        onAction={runAction}
        onBack={() => { setSelectedId(null); setFeedback(null) }}
        notice={<LoadNotice load={sectionLoad('trails')} what="trail progress" onRetry={() => void reloadProgress()} />}
      />}
    </div>
  )
}

function TrailIcon({ kind }: { kind: 'route' | 'badge' | 'flame' }) {
  return <svg className="trails-icon" viewBox="0 0 24 24" aria-hidden="true">
    {kind === 'route' ? <><circle cx="5" cy="18" r="3" /><circle cx="19" cy="6" r="3" /><path d="M8 18h4a3 3 0 0 0 3-3v-3a3 3 0 0 1 3-3" /></>
      : kind === 'badge' ? <><circle cx="12" cy="9" r="6" /><path d="m8 14-1 8 5-3 5 3-1-8M12 6v6m-3-3h6" /></>
      : <path d="M12 2c1 5 5 5 5 9 1-1 2-3 2-3s3 5 1 9a9 9 0 0 1-16-1C2 10 8 8 8 5c0 4 2 5 2 5s3-3 2-8Z" />}
  </svg>
}

// One trail summary that opens its details. Status is text, not colour alone.
function TrailRow({ trail, status, completedStopIds, now, origin, onOpen }: {
  trail: Trail, status: TrailStatus | null, completedStopIds: string[], now: number, origin: LatLng | null, onOpen: (id: string) => void,
}) {
  const done = trail.stops.filter(stop => completedStopIds.includes(stop.stopId)).length
  const expired = now > trail.validityEndMs
  const distance = origin ? haversineMeters(origin, trail.stops[0].location) : null
  return (
    <button type="button" className={`trails-row${expired ? ' is-expired' : ''}`} onClick={() => onOpen(trail.id)}>
      <img className="trails-row-image" src={trailArtwork[trail.artwork]} alt="" loading="lazy" width="1200" height="400" />
      <span className="trails-row-body">
        <span className="trails-row-top">
          <span className="trails-region" data-region={trail.area}>{trail.area}</span>
          <span className="trails-difficulty" data-difficulty={trail.difficulty}>{trail.difficulty}</span>
        </span>
        <span className="trails-row-title">{trail.name}</span>
        <span className="trails-meta">{trail.stops.length} {trail.stops.length === 1 ? 'stop' : 'stops'}{trail.stops.length > 1 ? ` · ${(trail.distanceMeters / 1000).toFixed(1)} km est.` : ''}{distance !== null ? ` · ${(distance / 1000).toFixed(1)} km away` : ''}{trail.demo ? ' · Mock trail' : ''}</span>
        {expired && <span className="trails-expired-label">Expired</span>}
        {status && <span className="trails-progress-line"><span className={`trails-status is-${status}`}>{STATUS_LABEL[status]}</span>{done} of {trail.stops.length} stops</span>}
        <span className="trails-row-footer"><span className="trails-reward">Up to {trailTotalPoints(trail)} pts{trail.reward.kind === 'badge' ? ' + badge' : ''}</span><span className="trails-row-cta">{status === 'active' || status === 'paused' ? 'Continue trail' : 'View trail'} <span aria-hidden="true">↗</span></span></span>
      </span>
    </button>
  )
}

type ChallengeItemProps = {
  challenge: Challenge,
  progress: ChallengeProgress | undefined,
  now: number,
  busy: boolean,
  ready: boolean,
  feedback: Feedback | null,
  onJoin: () => void,
  onLeave: () => void,
  pending: 'join' | 'leave' | null,
}

// One challenge as a native disclosure. Opening it shows criteria, progress, expiry and reward (R9 AC2).
function ChallengeItem({ challenge, progress, now, busy, ready, feedback, onJoin, onLeave, pending }: ChallengeItemProps) {
  const count = progress?.progress ?? 0
  const state = challengeStatus(progress, challenge, now)
  const status = !ready ? 'Progress unavailable' : state === 'active' ? 'In progress'
    : state === 'completed' ? 'Completed' : state === 'expired' ? 'Expired'
    : state === 'abandoned' ? 'Abandoned' : 'Not joined'
  const canJoin = (state === 'available' || state === 'abandoned') && now <= challenge.expiryMs
  const canLeave = state === 'active'
  const activityLabel = challenge.criteria.activity === 'centre_visit'
    ? `${challenge.criteria.target === 1 ? 'centre' : 'centres'} visited`
    : `${challenge.criteria.target === 1 ? 'purchase' : 'purchases'} made`

  return (
    <details className="trails-challenge" data-status={status} open={feedback !== null || undefined}>
      <summary>
        <span className="trails-quest-top">
          <span className="trails-challenge-icon" aria-hidden="true">{challenge.reward.kind === 'badge'
            ? <BadgeArtwork id={challenge.reward.badgeId} />
            : <BadgeArtwork id={challenge.criteria.activity === 'centre_visit' ? 'badge-five-visits' : 'b_first_bite'} />}</span>
          <span className="trails-quest-status">{status}</span>
          {challenge.demo && <span className="trails-quest-demo">Demo quest</span>}
        </span>
        <span className="trails-row-title">{challenge.objective}</span>
        <span className="trails-meta">{ready ? `${Math.min(count, challenge.criteria.target)} of ${challenge.criteria.target} ${activityLabel}` : 'Progress unavailable'}</span>
        {ready && <progress className="trails-progress" max={challenge.criteria.target} value={Math.min(count, challenge.criteria.target)} aria-label="Challenge progress" />}
        <span className="trails-reward"><RewardText reward={challenge.reward} /></span>
        <span className="trails-meta">Ends {formatDate(challenge.expiryMs)} · {canJoin ? 'Your next quest' : 'View quest'}</span>
      </summary>
      <div className="trails-challenge-body">
        <p>{challenge.description}</p>
        <section className="trails-quest-tasks" aria-label="Tasks to complete">
          <h4>Tasks to complete</h4>
          <ul>{challenge.tasks.map(task => <li key={task}>{task}</li>)}</ul>
        </section>
        {ready && state === 'abandoned' && <p className="trails-note">Your progress is saved. Rejoin to continue this quest.</p>}
        <FeedbackLine feedback={feedback?.tone === 'error' ? feedback : null} />
        {canJoin && (
          <button type="button" className="trails-primary trails-challenge-action" disabled={busy || !ready} aria-busy={pending === 'join'} onClick={onJoin}>
            {pending === 'join' && <span className="trails-button-spinner" aria-hidden="true" />}
            {pending === 'join' ? 'Joining…' : state === 'abandoned' ? 'Rejoin challenge' : 'Join challenge'}
          </button>
        )}
        {canLeave && <button type="button" className="trails-secondary trails-challenge-action" disabled={busy || !ready} aria-busy={pending === 'leave'} onClick={onLeave}>
          {pending === 'leave' && <span className="trails-button-spinner" aria-hidden="true" />}
          {pending === 'leave' ? 'Leaving…' : 'Leave challenge'}
        </button>}
      </div>
    </details>
  )
}

export default TrailsScreen
