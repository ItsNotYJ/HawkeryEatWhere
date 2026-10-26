import { useEffect, useRef, useState } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'
import loadingAnimation from './animations/MoneyTransferAnimation.json?url'
import successAnimation from './animations/PaySuccessAnimation.json?url'
import failureAnimation from './animations/PaymentFailedAnimation.json?url'

type Props = { state: 'processing' | 'success' | 'failure'; message: string; onReceipt: () => void; onBack: () => void; busy: boolean; title?: string; backLabel?: string; onExit?: () => void; exitLabel?: string }
const animations = { processing: loadingAnimation, success: successAnimation, failure: failureAnimation }

export default function PaymentProgress({ state, message, onReceipt, onBack, busy, title: customTitle, backLabel = 'Back to checkout', onExit, exitLabel = 'Cancel QR' }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => { heading.current?.focus() }, [state])
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const animation = lottie.loadAnimation({ container: container.current!, path: animations[state], renderer: 'svg', loop: state === 'processing', autoplay: !motion.matches })
    const updateMotion = () => {
      if (motion.matches) animation.goToAndStop(state === 'processing' ? animation.totalFrames / 2 : animation.totalFrames - 1, true)
      else { animation.goToAndPlay(0, true) }
    }
    motion.addEventListener('change', updateMotion)
    animation.addEventListener('DOMLoaded', updateMotion)
    animation.addEventListener('data_failed', () => setUnavailable(true))
    return () => { motion.removeEventListener('change', updateMotion); animation.destroy() }
  }, [state])
  const title = customTitle ?? (state === 'processing' ? 'Processing payment' : state === 'success' ? 'Payment successful' : 'Payment not completed')
  return <section className="qr-payment-progress" aria-busy={busy}>
    <div className="qr-payment-animation" ref={container} aria-hidden="true">{unavailable && <span>{state === 'success' ? '✓' : state === 'failure' ? '!' : '…'}</span>}</div>
    <h2 ref={heading} tabIndex={-1}>{title}</h2>
    <p role="status">{message}</p>
    <small>Simulated payment</small>
    {state === 'success' && <button type="button" disabled={busy} onClick={onReceipt}>{busy ? 'Opening receipt…' : 'View receipt'}</button>}
    {onExit && <button type="button" onClick={onExit}>{exitLabel}</button>}
    {state === 'failure' && <button type="button" onClick={onBack}>{backLabel}</button>}
  </section>
}
