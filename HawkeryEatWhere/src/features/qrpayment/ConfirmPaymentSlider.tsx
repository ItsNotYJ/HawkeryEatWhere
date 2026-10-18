import { useRef, useState } from 'react'

type Props = { busy: boolean; retry: boolean; onConfirm: () => void }
export default function ConfirmPaymentSlider({ busy, retry, onConfirm }: Props) {
  const [value, setValue] = useState(0)
  const startedAtThumb = useRef(false)
  function finish(current: HTMLInputElement, allowed: boolean) {
    if (allowed && Number(current.value) === 100 && !busy) onConfirm()
    setValue(0)
  }
  return <div className="qr-confirm-slider">
    <span aria-hidden="true">{busy ? 'Processing payment…' : retry ? 'Slide to retry payment' : 'Slide to confirm payment'}</span>
    <input type="range" min="0" max="100" value={value} disabled={busy} aria-label={retry ? 'Retry payment' : 'Confirm payment'} aria-valuetext={`${value} percent. Slide fully right to confirm.`}
      onChange={event => setValue(Number(event.target.value))}
      onPointerDown={event => { startedAtThumb.current = event.clientX <= event.currentTarget.getBoundingClientRect().left + 56 }}
      onPointerUp={event => finish(event.currentTarget, startedAtThumb.current)}
      onPointerCancel={() => setValue(0)}
      onKeyUp={event => { if (Number(event.currentTarget.value) === 100 && ['ArrowRight', 'ArrowLeft', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) finish(event.currentTarget, true) }} />
  </div>
}
