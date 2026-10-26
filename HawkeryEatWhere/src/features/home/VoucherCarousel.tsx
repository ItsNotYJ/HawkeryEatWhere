import { useCallback, useEffect, useRef, useState } from 'react'
import { CATALOGUE } from '../rewards/rewardsData'
import VoucherArtwork from '../rewards/VoucherArtwork'

const featured = CATALOGUE.filter(reward => reward.brand && reward.faceValueCents === 1000)

export default function VoucherCarousel({ onReward }: { onReward: (id: string) => void }) {
  const strip = useRef<HTMLUListElement>(null)
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return
    const change = () => setReducedMotion(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])

  const show = useCallback((index: number) => {
    const list = strip.current
    const card = list?.children[index] as HTMLElement | undefined
    if (list && card) list.scrollTo({ left: card.offsetLeft, behavior: reducedMotion ? 'auto' : 'smooth' })
    setActive(index)
  }, [reducedMotion])

  useEffect(() => {
    if (paused || hovered || reducedMotion) return
    const timer = window.setInterval(() => {
      if (!document.hidden) show((active + 1) % featured.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [active, paused, hovered, reducedMotion, show])

  return <section className="home-featured" aria-labelledby="home-featured-title" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node) && !(event.target as HTMLElement).closest('.home-carousel-toggle')) setPaused(true)
  }}>
    <div className="home-section-heading"><h2 id="home-featured-title">A little more rewarding</h2>
      <button className="home-carousel-toggle" type="button" disabled={reducedMotion} onClick={() => setPaused(value => !value)} aria-label={paused ? 'Resume voucher rotation' : 'Pause voucher rotation'} title={reducedMotion ? 'Automatic rotation disabled for reduced motion' : undefined}><span aria-hidden="true">{paused ? '▷' : 'Ⅱ'}</span></button>
    </div>
    <p className="home-section-note">Supermarket treats, earned with Hawker Points.</p>
    <ul ref={strip} className="home-voucher-strip" aria-label="Featured supermarket vouchers" onPointerDown={() => setPaused(true)} onScroll={() => {
      const list = strip.current
      if (!list) return
      const distances = [...list.children].map(card => Math.abs((card as HTMLElement).offsetLeft - list.scrollLeft))
      setActive(distances.indexOf(Math.min(...distances)))
    }}>
      {featured.map(reward => <li key={reward.id}>
        <button type="button" className="home-voucher-card" onClick={() => onReward(reward.id)} aria-label={`View ${reward.title}`}>
          <VoucherArtwork rewardId={reward.id} />
          <span className="home-voucher-caption"><strong>{reward.title}</strong><span>From 500 pts · $5, $10 &amp; $20</span></span>
        </button>
      </li>)}
    </ul>
    <div className="home-carousel-controls">
      <button type="button" aria-label="Previous voucher" onClick={() => { setPaused(true); show((active + featured.length - 1) % featured.length) }}>‹</button>
      <span aria-label={`Voucher ${active + 1} of ${featured.length}`} className="home-carousel-dots">{featured.map((reward, index) => <span key={reward.id} className={index === active ? 'is-active' : ''} />)}</span>
      <button type="button" aria-label="Next voucher" onClick={() => { setPaused(true); show((active + 1) % featured.length) }}>›</button>
    </div>
  </section>
}
