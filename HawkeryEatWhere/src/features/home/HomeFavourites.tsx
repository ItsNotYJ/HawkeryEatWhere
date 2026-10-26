import { useEffect, useState } from 'react'
import { auth } from '../../lib/firebase'
import { loadHomeFavourites, type HomeFavourite } from './homeFavouritesService'
import { isConfirmedPeriod, todayIso } from '../../lib/dates'
import HomeCentreDetails from './HomeCentreDetails'
import hawker1 from './assets/hawker1.jpg'
import hawker2 from './assets/hawker2.jpg'
import hawker3 from './assets/hawker3.jpg'

const thumbnails = [hawker1, hawker2, hawker3]

export default function HomeFavourites({ onViewAll }: { onViewAll: () => void }) {
  const [items, setItems] = useState<(HomeFavourite & { thumbnail: string })[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [selected, setSelected] = useState<HomeFavourite | null>(null)
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const user = auth?.currentUser
    const request = user ? loadHomeFavourites(user, controller.signal) : Promise.resolve([])
    void request.then(rows => {
      if (controller.signal.aborted) return
      setItems(rows.map(item => ({ ...item, thumbnail: thumbnails[Math.floor(Math.random() * thumbnails.length)] })))
      setStatus('ready')
    }).catch(() => { if (!controller.signal.aborted) setStatus('error') })
    return () => controller.abort()
  }, [attempt])

  return <section className="home-favourites" aria-labelledby="home-favourites-title">
    <div className="home-section-heading"><h2 id="home-favourites-title">Your favourite locations</h2><button type="button" onClick={onViewAll}>View all</button></div>
    {status === 'loading' ? <p role="status">Loading your saved locations…</p> : status === 'error' ? <p role="status">Your saved locations could not be loaded.</p> : !items.filter(item => !removed.has(item.id)).length ? <div className="home-favourites-empty"><p>Your next favourite is waiting.</p><span>Save a location in discovery to find it here.</span><button type="button" onClick={onViewAll}>Explore locations</button></div> : <>
      <ul className="home-favourite-strip" aria-label="Favourite locations">
        {items.filter(item => !removed.has(item.id)).map(item => <li key={item.id}><button className="home-favourite-card" type="button" onClick={() => item.centre && item.source ? setSelected(item) : onViewAll()}>
          <img src={item.thumbnail} alt="" loading="lazy" />
          <span className="home-favourite-copy"><strong>{item.centre?.name ?? 'Saved location unavailable'}</strong>
            <span className="home-favourite-address">{item.centre?.address || (item.centre?.postalCode ? `Singapore ${item.centre.postalCode}` : 'Address unavailable')}</span>
            <span className="home-favourite-closure">Upcoming Closures: {upcomingClosure(item)}</span>
          </span>
        </button></li>)}
      </ul>
      <p className="home-section-note">Tap a card to view details and updated closure information.</p>
    </>}
    {selected && <HomeCentreDetails key={selected.id} item={selected} onClose={() => setSelected(null)} onSavedChange={saved => setRemoved(current => { const next = new Set(current); if (saved) next.delete(selected.id); else next.add(selected.id); return next })} />}
    {status === 'error' && <button className="home-retry" type="button" aria-label="Reload favourites" onClick={() => { setStatus('loading'); setItems([]); setAttempt(value => value + 1) }}>↻</button>}
  </section>
}

function upcomingClosure(item: HomeFavourite): string {
  const today = todayIso()
  const next = item.closure?.periods.filter(isConfirmedPeriod).filter(period => period.startDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
  if (!next) return 'N.A.'
  const format = (value: string) => new Date(`${value}T00:00:00+08:00`).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' })
  return next.startDate === next.endDate ? format(next.startDate) : `${format(next.startDate)} – ${format(next.endDate)}`
}
