import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { formatCentsToSgd } from './money'

export type PayNowAuthorization = { checkoutKey: string; expiresAt: number }

export default function PayNowPayment({ checkoutKey, amountCents, onPaid }: { checkoutKey: string; amountCents: number; onPaid: (authorization: PayNowAuthorization | null) => void }) {
  const [attempt, setAttempt] = useState(0)
  const [code, setCode] = useState<{ image: string; expiresAt: number } | null>(null)
  const [error, setError] = useState('')
  const [paid, setPaid] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let active = true
    const expiresAt = Date.now() + 5 * 60_000
    // This application payload cannot initiate a bank payment.
    const payload = `HEW-SIMULATED-PAYNOW:v1:${JSON.stringify({ checkoutKey, amountCents, expiresAt, nonce: crypto.randomUUID() })}`
    void QRCode.toDataURL(payload, { width: 240, margin: 4 }).then(image => {
      if (active) setCode({ image, expiresAt })
    }).catch(() => { if (active) setError('PayNow QR could not be generated. Please retry.') })
    return () => { active = false }
  }, [checkoutKey, amountCents, attempt])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const expired = Boolean(code && now >= code.expiresAt)
  const seconds = code ? Math.min(300, Math.max(0, Math.ceil((code.expiresAt - now) / 1000))) : 0
  return <section className="qr-paynow" aria-label="Simulated PayNow payment">
    <h3>Simulated PayNow QR</h3>
    <p>SGD {formatCentsToSgd(amountCents)}. Scan for a demo only.</p>
    {error ? <p role="alert">{error}</p> : !code ? <p role="status">Generating QR…</p> : expired ? <p role="status">QR expired. Generate a new code to continue.</p> : <>
      {!paid && <img src={code.image} width="240" height="240" alt="Simulated PayNow QR code" />}
      <p role="status">{paid ? 'Demo payment received. Slide below to finish checkout.' : 'No bank payment is processed. Use the demo button after scanning.'}</p>
      <p>Expires in <time>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time></p>
      {!paid && <button type="button" onClick={() => {
        if (Date.now() >= code.expiresAt) { setNow(Date.now()); return }
        setPaid(true); onPaid({ checkoutKey, expiresAt: code.expiresAt })
      }}>Simulate PayNow payment</button>}
    </>}
    {(expired || error) && <button type="button" onClick={() => { setCode(null); setError(''); setPaid(false); onPaid(null); setAttempt(value => value + 1) }}>Generate new PayNow QR</button>}
  </section>
}
