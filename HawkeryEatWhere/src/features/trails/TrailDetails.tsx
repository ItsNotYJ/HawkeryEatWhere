// Trail details and the active trail controls (R2, R3, R4, R5, R7).
// Every change goes through onAction, which calls advanceChallengeTrailProgress.
// The device location is used only for the within radius decision and is then discarded.
import { useEffect, useMemo, useState } from 'react'
import type { ProgressEvent } from '../../contract/featureInterfaces'
import { getCentreData } from '../../lib/centreData/provider'
import type { CentreRecord } from '../../lib/centreData/models'
import TrailStopsMap, { type StopPoint } from './TrailStopsMap'
import { STATUS_LABEL, badgeName, displayStatus, formatDate, type Feedback } from './trailsDisplay'
import type { RewardSpec, Trail } from './trailSeed'
import { LOAD_TIMEOUT_MS, withTimeout, type UserTrail } from './trailsService'
import { withinRadius } from './withinRadius'

// Geolocation wait for a check-in, team confirmed default (R5 AC5).
const GEO_TIMEOUT_MS = 20_000

// Reward text with a visible simulated label, never shown as money or CDC value (R2 AC6, R7 AC6).
export function RewardText({ reward }: { reward: RewardSpec | { kind: 'none' } }) {
  if (reward.kind === 'none') return null
  return (
    <span className="trails-reward">
      {reward.kind === 'points' ? `${reward.points} bonus Hawker Points` : `${badgeName(reward.badgeId)} badge`}
      <span className="simulated-value-tag">simulated</span>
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
  onAction: (event: ProgressEvent) => Promise<void>,
  onBack: () => void,
}

function TrailDetails({ trail, userTrail, openTrail, now, busy, ready, feedback, setFeedback, onAction, onBack }: Props) {
  // Actions wait for a progress read, so the one active trail rule is checked against current data.
  const locked = busy || !ready
  const [centres, setCentres] = useState<Map<string, CentreRecord | null> | null>(null)
  const [locatingStop, setLocatingStop] = useState<string | null>(null)
  const [confirmAbandon, setConfirmAbandon] = useState(false)

  // Resolve each stop centre by stable id. A failed or slow lookup marks every stop unavailable (R2 AC4).
  useEffect(() => {
    let active = true
    const module = getCentreData()
    const ids = [...new Set(trail.stops.map((s) => s.centreId))]
    withTimeout(Promise.all(ids.map((id) => module.lookupCentre(id))), LOAD_TIMEOUT_MS, 'timeout')
      .then((records) => new Map(ids.map((id, i) => [id, records[i]])))
      .catch(() => new Map(ids.map((id) => [id, null])))
      .then((map) => { if (active) setCentres(map) })
    return () => { active = false }
  }, [trail])

  const status = userTrail ? displayStatus(userTrail, trail, now) : null
  const done = useMemo(() => new Set(userTrail?.completedStopIds ?? []), [userTrail])
  const points = useMemo<StopPoint[]>(() => trail.stops.flatMap((stop, i) => {
    const centre = centres?.get(stop.centreId)
    return centre ? [{ stopId: stop.stopId, order: i + 1, name: centre.name, latitude: centre.latitude, longitude: centre.longitude, done: done.has(stop.stopId) }] : []
  }), [trail, centres, done])

  // Start rule checks mirror the server so the reason shows before any request (R3).
  const startBlock =
    now < trail.validityStartMs ? 'This trail is not yet available.'
    : now > trail.validityEndMs ? 'This trail is no longer available.'
    : status === 'completed' ? 'You have already completed this trail.'
    : openTrail && openTrail.trailId !== trail.id ? 'Only one active trail is allowed at a time. Finish or abandon your current trail first.'
    : null
  const canStart = !userTrail || status === 'abandoned' || status === 'expired'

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
    await onAction({ kind: 'stop_checkin', trailId: trail.id, stopId, withinRadius: true })
  }

  const completedCount = trail.stops.filter((s) => done.has(s.stopId)).length
  const isActive = status === 'active'

  return (
    <article className="trails-details" aria-labelledby="trail-details-title">
      <button type="button" className="trails-back" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        All trails
      </button>

      <header className="trails-details-head">
        <h2 id="trail-details-title">{trail.name}</h2>
        <p>{trail.objective}</p>
        <p className="trails-meta">{trail.theme} · {trail.area} · {trail.distanceBand} · {trail.difficulty}</p>
        <p className="trails-meta">Valid {formatDate(trail.validityStartMs)} to {formatDate(trail.validityEndMs)}</p>
        <p>Reward: <RewardText reward={trail.reward} /></p>
      </header>

      <section className="trails-actions" aria-label="Trail progress and actions">
        {status && (
          <p className="trails-progress-line">
            <span className={`trails-status is-${status}`}>{STATUS_LABEL[status]}</span>
            {completedCount} of {trail.stops.length} stops completed
          </p>
        )}
        {status && status !== 'completed' && (
          <progress className="trails-progress" max={trail.stops.length} value={completedCount} aria-label="Stops completed" />
        )}

        <FeedbackLine feedback={feedback} />

        <div className="trails-buttons">
          {canStart && (startBlock
            ? <p className="trails-note">{startBlock}</p>
            : <button type="button" className="trails-primary" disabled={locked} onClick={() => void onAction({ kind: 'trail_start', trailId: trail.id })}>
                {busy ? 'Starting…' : 'Start trail'}
              </button>)}
          {isActive && (
            <button type="button" className="trails-secondary" disabled={locked} onClick={() => void onAction({ kind: 'trail_transition', trailId: trail.id, to: 'paused' })}>
              Pause trail
            </button>
          )}
          {status === 'paused' && (
            <button type="button" className="trails-primary" disabled={locked} onClick={() => void onAction({ kind: 'trail_transition', trailId: trail.id, to: 'active' })}>
              Resume trail
            </button>
          )}
          {(isActive || status === 'paused') && !confirmAbandon && (
            <button type="button" className="trails-quiet" disabled={locked} onClick={() => setConfirmAbandon(true)}>
              Abandon trail
            </button>
          )}
        </div>

        {/* Abandon needs a distinct confirmation. Keeping the trail changes nothing (R4 AC3, AC5). */}
        {confirmAbandon && (isActive || status === 'paused') && (
          <div className="trails-confirm" role="group" aria-labelledby="abandon-question">
            <p id="abandon-question">Abandon this trail? It moves to your history and you can start another trail.</p>
            <div className="trails-buttons">
              <button type="button" className="trails-danger" disabled={locked} onClick={() => { setConfirmAbandon(false); void onAction({ kind: 'trail_transition', trailId: trail.id, to: 'abandoned' }) }}>
                Yes, abandon trail
              </button>
              <button type="button" className="trails-secondary" onClick={() => setConfirmAbandon(false)}>Keep trail</button>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="trail-stops-title">
        <h3 id="trail-stops-title" className="trails-subhead">Stops</h3>
        {centres === null
          ? <p className="trails-note" role="status">Loading stop centres…</p>
          : <TrailStopsMap points={points} />}
        <ol className="trails-stops">
          {trail.stops.map((stop, i) => {
            const centre = centres?.get(stop.centreId)
            const stopDone = done.has(stop.stopId)
            return (
              <li key={stop.stopId} className={`trails-stop${stopDone ? ' is-done' : ''}`}>
                <span className="trails-stop-num" aria-hidden="true">{stopDone ? '✓' : i + 1}</span>
                <div className="trails-stop-body">
                  <p className="trails-stop-name">
                    {centres === null ? 'Loading centre…' : centre ? centre.name : 'Centre information unavailable'}
                  </p>
                  <p className="trails-stop-state">{stopDone ? 'Completed' : 'Not completed'}</p>
                  <p className="trails-meta">Check in within {stop.checkInRadiusMeters} m of the centre to complete this stop.</p>
                  {stop.qualifyingPurchase && <p className="trails-meta">Or: {stop.qualifyingPurchase.description}.</p>}
                  {isActive && !stopDone && (
                    <button
                      type="button"
                      className="trails-secondary"
                      disabled={locked || locatingStop !== null || !centre}
                      onClick={() => void checkIn(stop.stopId, stop.centreId, stop.checkInRadiusMeters)}
                    >
                      {locatingStop === stop.stopId ? 'Finding your location…' : `Check in at stop ${i + 1}`}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
        {status === 'paused' && <p className="trails-note">Resume this trail to check in.</p>}
      </section>
    </article>
  )
}

export default TrailDetails
