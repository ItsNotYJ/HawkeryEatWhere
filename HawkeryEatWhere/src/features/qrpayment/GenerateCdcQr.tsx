import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import SimulatedValue from '../../components/SimulatedValue'
import { cdcDisplayPayload } from './cdcDisplay'
import { auth } from '../../lib/firebase'
import { createCdcQr, cancelCdcQr, watchCdcQr } from './cdcQrService'
import type { CdcQrPayment } from './cdcQrPayload'
import type { CdcWallet } from './models'

export default function GenerateCdcQr({ wallet, onBack, onPaid }: { wallet: CdcWallet | null; onBack: () => void; onPaid?: () => void }) {
  const [category, setCategory] = useState<'general' | 'supermarket'>('general')
  const [error, setError] = useState('')
  const [input, setInput] = useState('')
  const [image, setImage] = useState('')
  const [payment, setPayment] = useState<CdcQrPayment | null>(null)
  const [busy, setBusy] = useState(false)
  const pending = useRef<CdcQrPayment | null>(null)
  const generation = useRef(0)
  const paidCallback = useRef(onPaid)
  useEffect(() => { paidCallback.current = onPaid }, [onPaid])
  // Codes still expire on the server if a network failure prevents cancellation.
  useEffect(() => () => { generation.current++; if (pending.current?.status === 'pending') void cancelCdcQr(pending.current.token).catch(() => {}) }, [])
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  const linked = wallet && wallet.linked !== false
  const expiry = wallet?.[category === 'general' ? 'generalExpiry' : 'supermarketExpiry'] ?? 0
  const balance = linked && expiry > now ? wallet[category === 'general' ? 'generalCents' : 'supermarketCents'] : 0
  const result = cdcDisplayPayload(input, balance, category)
  const validation = input && 'error' in result ? result.error : ''
  const expired = payment?.status === 'pending' && payment.expiresAt <= now
  const ready = payment?.status === 'pending' && !expired && image
  useEffect(() => {
    if (!payment || payment.status !== 'pending') return
    let stop: (() => void) | undefined
    let current = true
    const version = generation.current
    try {
      stop = watchCdcQr(auth?.currentUser?.uid ?? '', update => {
        if (!current || generation.current !== version) return
        if (update.token !== payment.token) {
          setPayment(null); setImage(''); pending.current = null
          setError('This QR code was replaced. Generate a new code.')
          return
        }
        if (update.status !== 'pending') {
          if (pending.current?.status !== 'pending') return
          pending.current = update
          setPayment(update); setImage('')
          if (update.status === 'redeemed') { setInput(''); paidCallback.current?.() }
        }
      }, () => { if (current && generation.current === version) { setImage(''); setError('Payment updates disconnected. Generate a new code to reconnect.') } })
    } catch { queueMicrotask(() => { if (current && generation.current === version) { setImage(''); setError('Payment updates are unavailable. Generate a new code to retry.') } }) }
    return () => { current = false; stop?.() }
  }, [payment])
  function clearCode() {
    generation.current++
    if (pending.current?.status === 'pending') void cancelCdcQr(pending.current.token).catch(() => {})
    pending.current = null; setPayment(null); setImage(''); setError(''); setBusy(false)
  }
  async function generate() {
    if (busy || validation || !linked || !('cents' in result)) return
    clearCode()
    const version = generation.current
    setBusy(true)
    let created: CdcQrPayment | null = null
    try {
      created = await createCdcQr(result.cents, category)
      const url = await QRCode.toDataURL(`HEW-CDC-PAY:v1:${created.token}`)
      if (generation.current !== version) { void cancelCdcQr(created.token).catch(() => {}); return }
      pending.current = created; setPayment(created); setImage(url)
    } catch (reason) {
      if (created) void cancelCdcQr(created.token).catch(() => {})
      if (generation.current === version) setError(reason instanceof Error ? reason.message : 'QR could not be generated. Please retry.')
    } finally { if (generation.current === version) setBusy(false) }
  }
  function selectCategory(value: typeof category) {
    if (value === category) return
    clearCode(); setCategory(value); setInput('')
  }
  return <section className="qrpayment-screen qr-generate-screen">
    <header className="qr-wallet-header">
      <button className="qr-wallet-icon" type="button" aria-label="Back to CDC wallet" onClick={onBack}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
      <h1>CDC QR</h1>
    </header>
    <div className="qr-wallet-tabs" role="tablist" aria-label="CDC QR voucher category">
      {(['general', 'supermarket'] as const).map(value => <button key={value} id={`qr-generate-tab-${value}`} type="button" role="tab" aria-selected={category === value} aria-controls="qr-generate-panel" tabIndex={category === value ? 0 : -1} onClick={() => selectCategory(value)} onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const next = event.key === 'Home' ? 'general' : event.key === 'End' ? 'supermarket' : category === 'general' ? 'supermarket' : 'general'
        selectCategory(next)
        document.getElementById(`qr-generate-tab-${next}`)?.focus()
      }}>{value === 'general' ? 'General CDC' : 'Supermarket CDC'}</button>)}
    </div>
    <div id="qr-generate-panel" className="qr-generate" role="tabpanel" aria-labelledby={`qr-generate-tab-${category}`} tabIndex={0}>
      <div className="qr-generate-balance">
        <p>Balance Remaining</p>
        <strong>SGD <SimulatedValue label="" cents={balance} /></strong>
        <small>Simulated CDC vouchers</small>
      </div>
      {!linked && <p>Link a household wallet first.</p>}
      {payment?.status === 'redeemed' && <div className="qr-payment-cheer" role="status">
        <div className="qr-link-confetti" aria-hidden="true">{Array.from({ length: 16 }, (_, index) => <i key={index} style={{ left: `${(index * 7) % 100}%`, animationDelay: `${(index % 5) * 90}ms` }} />)}</div>
        <strong>Hooray! Payment successful!</strong>
        <p>SGD <SimulatedValue label="" cents={payment.amountCents} /> redeemed. Your simulated CDC purchase is complete.</p>
      </div>}
      {ready && <div className="qr-generate-code">
        <p>Show QR Code to Merchant to redeem.</p>
        <img src={image} width="240" height="240" alt={`${category === 'general' ? 'General' : 'Supermarket'} CDC QR code, simulated`} />
        <strong>SGD <SimulatedValue label="" cents={payment.amountCents} /></strong>
        <small>Valid for one minute. Redeem once.</small>
      </div>}
      {expired && <p role="status">This QR code has expired. Generate a new code.</p>}
      <label htmlFor="qr-display-amount">CDC Amount to Redeem: (SGD)</label>
      <input disabled={!linked || balance === 0} id="qr-display-amount" inputMode="decimal" placeholder="0.00" value={input} aria-invalid={Boolean(validation)} aria-describedby={validation ? 'qr-amount-error' : undefined} onChange={event => { clearCode(); setInput(event.target.value) }} />
      {validation && <p key={validation} id="qr-amount-error" role="alert" className="qr-inline-alert">{validation}</p>}
      {error && <p role="alert" className="qr-inline-alert">{error}</p>}
      <p className="qr-generate-consent">Generate a QR to authorize a merchant to redeem this simulated amount.</p>
      <button type="button" disabled={busy || !linked || !input || Boolean(validation)} onClick={() => void generate()}>{busy ? 'Generating QR code…' : ready ? 'Regenerate QR' : 'Generate QR'}</button>
    </div>
  </section>
}
