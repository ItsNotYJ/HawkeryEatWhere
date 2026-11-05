import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import BadgeArtwork from './BadgeArtwork'
import { subscribeToBadgeAwards, subscribeToTrailStops, type CompletedTrailStop } from './badgeSubscription'
import { TRAILS } from './trailSeed'
import { badgeName } from './trailsDisplay'
import './badgeCelebration.css'

type Achievement = { kind: 'badge'; badgeId: string } | ({ kind: 'stop' } & CompletedTrailStop)

export default function BadgeCelebration({ uid }: { uid: string }) {
  const [queue, setQueue] = useState<Achievement[]>([])
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    const failed = () => setUnavailable(true)
    const badges = subscribeToBadgeAwards(uid, ids => setQueue(current => [...current, ...ids.map(badgeId => ({ kind: 'badge' as const, badgeId }))]), failed)
    const stops = subscribeToTrailStops(uid, completed => setQueue(current => [...current, ...completed.map(stop => ({ kind: 'stop' as const, ...stop }))]), failed)
    return () => { badges(); stops() }
  }, [uid])
  const achievement = queue[0]
  return <>
    {achievement && <Celebration achievement={achievement} onDismiss={() => setQueue(current => current.slice(1))} />}
    {unavailable && <p className="badge-live-notice" role="status">Live achievement celebrations are unavailable. Your saved progress remains in Trails.</p>}
  </>
}

function Celebration({ achievement, onDismiss }: { achievement: Achievement; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const element = dialog.current
    element?.showModal()
    element?.querySelector('button')?.focus()
    return () => { element?.close(); if (previous?.isConnected) previous.focus() }
  }, [])

  const trail = achievement.kind === 'stop' ? TRAILS.find(item => item.id === achievement.trailId) : undefined
  const stopIndex = achievement.kind === 'stop' ? trail?.stops.findIndex(stop => stop.stopId === achievement.stopId) : undefined
  const stop = stopIndex !== undefined ? trail?.stops[stopIndex] : undefined
  const badge = achievement.kind === 'badge' ? achievement.badgeId : 'b_trailblazer'
  const key = achievement.kind === 'badge' ? achievement.badgeId : `${achievement.trailId}:${achievement.stopId}`

  return createPortal(<dialog ref={dialog} className="badge-celebration" aria-labelledby="badge-celebration-title"
    aria-describedby="badge-celebration-message" onCancel={event => { event.preventDefault(); onDismiss() }}>
    <div key={key} className="badge-celebration-confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, index) =>
      <i key={index} style={{ left: `${(index * 37) % 100}%`, animationDelay: `${index % 6 * 90}ms`, rotate: `${index * 29}deg` }} />)}</div>
    <BadgeArtwork id={badge} />
    <h2 id="badge-celebration-title">Congratulations!</h2>
    <p id="badge-celebration-message">{achievement.kind === 'badge'
      ? <>You have earned the <strong>{badgeName(badge)}</strong> badge!</>
      : <>You completed <strong>stop {(stopIndex ?? 0) + 1}{stop ? ` at ${stop.location.name}` : ''}</strong> on {trail?.name ?? 'your trail'}!</>}</p>
    <button type="button" onClick={onDismiss}>Yay!</button>
  </dialog>, document.body)
}
