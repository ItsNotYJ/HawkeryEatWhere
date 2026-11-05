// Trail details and the active trail controls (R2, R3, R4, R5, R7).
// Every change goes through onAction, which calls advanceChallengeTrailProgress.
// The device location is used only for the within radius decision and is then discarded.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ProgressEvent } from '../../contract/featureInterfaces'
import TrailStopsMap, { type StopPoint } from './TrailStopsMap'
import { STATUS_LABEL, badgeName, displayStatus, formatDate, type Feedback } from './trailsDisplay'
import type { RewardSpec, Trail } from './trailSeed'
import { withTimeout, type UserTrail } from './trailsService'
import { withinRadius } from './withinRadius'
import { trailStopPoints, trailTotalPoints } from './trailRewards'
import { trailArtwork } from './trailArtwork'

// Geolocation wait for a check-in, team confirmed default (R5 AC5).
const GEO_TIMEOUT_MS = 20_000

// Reward text uses Hawker Points, never money or CDC value. Point labels omit the simulation tag as requested.
export function RewardText({ reward }: { reward: RewardSpec | { kind: 'none' } }) {
  if (reward.kind === 'none') return null
  return (
    <span className="trails-reward">
      {reward.kind === 'points' ? `${reward.points} bonus Hawker Points` : `${badgeName(reward.badgeId)} badge`}
      {reward.kind === 'badge' && <span className="simulated-value-tag">simulated</span>}
    </span>
  )
}

export function FeedbackLine({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null
  const prefix = feedback.tone === 'error' ? 'Not recorded. ' : feedback.tone === 'success' ? 'Done. ' : ''
  return (
    <p className={`trails-feedback is-${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
      {prefix}{feedback.text}
    </p>
  )
}

type Props = {
  trail: Trail,
  userTrail: UserTrail | undefined,
  // The user's active or paused trail, on any trail, for the one active trail rule.
  openTrail: UserTrail | undefined,
  now: number,
  // busy is true while an action is pending. ready is false until progress has loaded.
  busy: boolean,
  ready: boolean,
  feedback: Feedback | null,
  setFeedback: (feedback: Feedback | null) => void,
  onAction: (event: ProgressEvent) => Promise<boolean>,
  onBack: () => void,
  notice?: ReactNode,
}

function TrailDetails({ trail, userTrail, openTrail, now, busy, ready, feedback, setFeedback, onAction, onBack, notice }: Props) {
  // Actions wait for a progress read, so the one active trail rule is checked against current data.
  const [locatingStop, setLocatingStop] = useState<string | null>(null)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [pending, setPending] = useState<{ event: ProgressEvent; status: UserTrail['status'] | null } | null>(null)
  const [celebrating, setCelebrating] = useState(false)
  const locked = busy || !ready || locatingStop !== null || pending !== null

  const dialog = useRef<HTMLDialogElement>(null)
  const closeLocked = busy || locatingStop !== null || pending !== null

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    const element = dialog.current
    document.body.style.overflow = 'hidden'
    element?.showModal()
    return () => { element?.close(); document.body.style.overflow = overflow; previous?.focus() }
  }, [])

  // Resolve each fixed destination by its stable catalogue identifier. Source records were checked when the catalogue was published.
  const centres = useMemo(() => new Map(trail.stops.map(stop => [stop.centreId, stop.location])), [trail])

  const status = userTrail ? displayStatus(userTrail, trail, now) : null
  const done = useMemo(() => new Set(userTrail?.completedStopIds ?? []), [userTrail])
  const actionStatus = pending ? pending.status : status
  const pendingKind = pending?.event.kind === 'trail_transition' ? pending.event.to : pending?.event.kind
  const points = useMemo<StopPoint[]>(() => trail.stops.flatMap((stop, i) => {
    const centre = centres?.get(stop.centreId)
    return centre ? [{ stopId: stop.stopId, order: i + 1, name: centre.name, latitude: centre.latitude, longitude: centre.longitude }] : []
  }), [trail, centres])

  // Start rule checks mirror the server so the reason shows before any request (R3).
  const startBlock =
    now < trail.validityStartMs ? 'This trail is not yet available.'
    : now > trail.validityEndMs ? 'This trail is no longer available.'
    : status === 'completed' ? 'You have already completed this trail.'
    : openTrail && openTrail.trailId !== trail.id ? 'Only one active trail is allowed at a time. Finish or abandon your current trail first.'
    : null
  const canStart = !actionStatus || actionStatus === 'abandoned' || actionStatus === 'expired'

  async function act(event: ProgressEvent) {
    setPending({ event, status })
    setCelebrating(false)
    try {
      const confirmed = await onAction(event)
      if (confirmed && event.kind === 'trail_start') setCelebrating(true)
    } finally { setPending(null) }
  }

  async function checkIn(stopId: string, centreId: string, radius: number) {
    setFeedback(null)
    const centre = centres?.get(centreId)
    if (!centre) {
      setFeedback({ tone: 'error', text: 'This stop centre location is unavailable, so the check-in cannot be verified.' })
      return
    }
    if (!navigator.geolocation) {
      setFeedback({ tone: 'error', text: 'This browser cannot share your location, so check-in is unavailable.' })
      return
    }
    setLocatingStop(stopId)
    let inside: boolean
    try {
      const position = await withTimeout(new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: GEO_TIMEOUT_MS, maximumAge: 0 }),
      ), GEO_TIMEOUT_MS, 'timeout')
      // Only the boolean leaves this block. Raw coordinates are never stored or sent (NFR-PRI-02).
      inside = withinRadius({ latitude: position.coords.latitude, longitude: position.coords.longitude }, centre, radius)
    } catch (error) {
      setLocatingStop(null)
      const denied = typeof error === 'object' && error !== null && (error as GeolocationPositionError).code === 1
      setFeedback({
        tone: 'error',
        text: denied
          ? 'Location access is blocked. Allow location for this site to check in.'
          : 'Your location could not be determined. Try again in an open area.',
      })
      return
    }
    setLocatingStop(null)
    if (!inside) {
      setFeedback({ tone: 'error', text: `You are outside the permitted distance. Move within ${radius} m of ${centre.name} and try again.` })
      return
    }
    await act({ kind: 'stop_checkin', trailId: trail.id, stopId, withinRadius: true })
  }

  const completedCount = trail.stops.filter((s) => done.has(s.stopId)).length
  const isActive = actionStatus === 'active'
  const pendingStopId = pending?.event.kind === 'stop_checkin' ? pending.event.stopId : null
  const nextStopIndex = trail.stops.findIndex(stop => pendingStopId ? stop.stopId === pendingStopId : !done.has(stop.stopId))
  const nextStop = trail.stops[nextStopIndex]
  const checkingIn = locatingStop !== null || pendingKind === 'stop_checkin'

  return createPortal(
    <dialog ref={dialog} className="trails trails-overlay" aria-labelledby="trail-details-title" aria-modal="true"
      onCancel={event => { event.preventDefault(); if (!closeLocked) onBack() }}
      onClick={event => {
        if (event.target !== event.currentTarget || closeLocked) return
        const box = event.currentTarget.getBoundingClientRect()
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onBack()
      }}>
      <div className="trails-overlay-toolbar"><span>Your trail briefing</span><button type="button" aria-label="Close trail details" disabled={closeLocked} onClick={onBack}>×</button></div>
      <div className="trails-overlay-scroll">
        <article className="trails-details" aria-labelledby="trail-details-title">
          <img className="trails-details-image" src={trailArtwork[trail.artwork]} alt="" />
          <header className="trails-details-head">
            <div className="trails-row-top"><span className="trails-region" data-region={trail.area}>{trail.area}</span><span className="trails-difficulty" data-difficulty={trail.difficulty}>{trail.difficulty}</span></div>
            <h2 id="trail-details-title">{trail.name}</h2>
            <p>{trail.objective}</p>
            <p className="trails-meta">{trail.theme}</p>
          </header>
          <dl className="trails-detail-stats" aria-label="Trail goals">
            <div><dt>Points to earn</dt><dd>{trailTotalPoints(trail)}{trail.reward.kind === 'badge' ? ' + badge' : ''}</dd></div>
            <div><dt>Stops to explore</dt><dd>{trail.stops.length}</dd></div>
            <div><dt>Route estimate</dt><dd>{trail.stops.length === 1 ? 'One stop' : `${(trail.distanceMeters / 1000).toFixed(1)} km`}</dd></div>
          </dl>
          {trail.demo && <p className="trails-demo-note">Mock presentation trail at the CCDS teaching lab block N4. Indoor GPS accuracy may vary.</p>}
          {notice}

          <section className="trails-actions" data-trail-state={status ?? undefined} aria-label="Trail progress and actions">
            {celebrating && <div className="trails-confetti" aria-hidden="true" onAnimationEnd={() => setCelebrating(false)}>{Array.from({ length: 16 }, (_, index) => <i key={index} style={{ left: `${(index * 7) % 100}%`, animationDelay: `${(index % 5) * 90}ms`, rotate: `${index * 31}deg` }} />)}</div>}
            <h3 className="trails-subhead">Your progress</h3>
            {ready && (
              <p className="trails-progress-line">
                <span className={`trails-status${status ? ` is-${status}` : ''}`}>{now > trail.validityEndMs ? 'Expired' : status ? STATUS_LABEL[status] : 'Not started'}</span>
                {completedCount} of {trail.stops.length} stops completed
              </p>
            )}
            {ready && (
              <progress className="trails-progress" max={trail.stops.length} value={completedCount} aria-label="Stops completed" />
            )}

            {ready && (status === 'active' || status === 'paused') && <p className={`trails-state-hint is-${status}`} role="status">{status === 'paused' ? 'Trail paused. Resume to check in and earn points.' : 'Trail ongoing. Check in at each checkpoint to keep going.'}</p>}
            <FeedbackLine feedback={feedback} />

            <div className="trails-buttons trails-action-buttons">
              {isActive && nextStop && <button type="button" className="trails-primary trails-check-in" data-stop={nextStopIndex + 1}
                aria-busy={checkingIn} disabled={locked || !centres.has(nextStop.centreId)}
                onClick={() => void checkIn(nextStop.stopId, nextStop.centreId, nextStop.checkInRadiusMeters)}>
                {checkingIn ? <span className="trails-button-spinner" aria-hidden="true" /> : <span className="trails-check-in-number" aria-hidden="true">{nextStopIndex + 1}</span>}
                {locatingStop ? 'Finding your location…' : pendingKind === 'stop_checkin' ? 'Checking in…' : `Check in at stop ${nextStopIndex + 1}`}
              </button>}
              {canStart && (startBlock
                ? <p className="trails-note">{startBlock}</p>
                : <button type="button" className="trails-primary trails-start" aria-busy={pendingKind === 'trail_start'} disabled={locked} onClick={() => void act({ kind: 'trail_start', trailId: trail.id })}>
                    {pendingKind === 'trail_start' && <span className="trails-button-spinner" aria-hidden="true" />}{pendingKind === 'trail_start' ? 'Starting…' : 'Start trail'}
                  </button>)}
              {isActive && (
                <button type="button" className="trails-primary" aria-busy={pendingKind === 'paused'} disabled={locked} onClick={() => void act({ kind: 'trail_transition', trailId: trail.id, to: 'paused' })}>
                  {pendingKind === 'paused' && <span className="trails-button-spinner" aria-hidden="true" />}{pendingKind === 'paused' ? 'Pausing…' : 'Pause trail'}
                </button>
              )}
              {actionStatus === 'paused' && (
                <button type="button" className="trails-primary" aria-busy={pendingKind === 'active'} disabled={locked} onClick={() => void act({ kind: 'trail_transition', trailId: trail.id, to: 'active' })}>
                  {pendingKind === 'active' && <span className="trails-button-spinner" aria-hidden="true" />}{pendingKind === 'active' ? 'Resuming…' : 'Resume trail'}
                </button>
              )}
              {(isActive || actionStatus === 'paused') && !confirmAbandon && (
                <button type="button" className="trails-danger" aria-busy={pendingKind === 'abandoned'} disabled={locked} onClick={() => setConfirmAbandon(true)}>
                  {pendingKind === 'abandoned' && <span className="trails-button-spinner" aria-hidden="true" />}{pendingKind === 'abandoned' ? 'Abandoning…' : 'Abandon trail'}
                </button>
              )}
            </div>

            {/* Abandon needs a distinct confirmation. Keeping the trail changes nothing (R4 AC3, AC5). */}
            {confirmAbandon && (isActive || actionStatus === 'paused') && (
              <div className="trails-confirm" role="group" aria-labelledby="abandon-question">
                <p id="abandon-question">Abandon this trail? It moves to your history and you can start another trail.</p>
                <div className="trails-buttons trails-action-buttons">
                  <button type="button" className="trails-danger" disabled={locked} onClick={() => { setConfirmAbandon(false); void act({ kind: 'trail_transition', trailId: trail.id, to: 'abandoned' }) }}>
                    Yes, abandon trail
                  </button>
                  <button type="button" className="trails-secondary" onClick={() => setConfirmAbandon(false)}>Keep trail</button>
                </div>
              </div>
            )}
          </section>

          <section aria-labelledby="trail-stops-title">
            <h3 id="trail-stops-title" className="trails-subhead">Your route, one bite at a time</h3>
            <TrailStopsMap points={points} completedStopIds={userTrail?.completedStopIds} />
            <p className="trails-checkin-hint">Check in within {trail.stops[0].checkInRadiusMeters} m of each checkpoint to complete its stop.</p>
            <ol className="trails-stops">
              {trail.stops.map((stop, i) => {
                const centre = centres?.get(stop.centreId)
                const stopDone = done.has(stop.stopId)
                return (
                  <li key={stop.stopId} className={`trails-stop${stopDone ? ' is-done' : ''}`} data-stop={i + 1}>
                    <span className="trails-stop-num trails-checkpoint" data-stop={i + 1} aria-hidden="true">{i + 1}{stopDone && <small>✓</small>}</span>
                    <div className="trails-stop-body">
                      <p className="trails-stop-name">
                        {centre ? centre.name : 'Centre information unavailable'}
                      </p>
                      <p className="trails-stop-state">{stopDone ? 'Completed' : 'Not completed'} · {trailStopPoints(trail, stop.stopId)} points</p>
                      <p className="trails-meta">{stop.location.address} · {stop.location.source}</p>
                      {stop.qualifyingPurchase && <p className="trails-meta">Or: {stop.qualifyingPurchase.description}.</p>}
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>
          <details className="trails-fine-print">
            <summary>Trail rules and source information</summary>
            <p className="trails-validity">Valid {formatDate(trail.validityStartMs)} to {formatDate(trail.validityEndMs)}.</p>
            <p>Each stop awards its points once per trail. Restarting does not award completed stops again.</p>
            {trail.reward.kind === 'badge' && <p>Completion reward: <RewardText reward={trail.reward} /></p>}
            <p>Distances are straight line estimates. Walking routes may be longer.</p>
            <p>Stop locations verified on 28 Oct 2026. This is not live opening or closure information.</p>
          </details>
        </article>
      </div>
    </dialog>, document.body,
  )
}

export default TrailDetails
