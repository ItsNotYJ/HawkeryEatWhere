import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import QrRedemptionProgress from './QrRedemptionProgress'
import SimulatedValue from '../../components/SimulatedValue'
import { cdcDisplayPayload } from './cdcDisplay'
import { auth } from '../../lib/firebase'
import { createCdcQr, cancelCdcQr, watchCdcQr } from './cdcQrService'
import type { CdcQrPayment } from './cdcQrPayload'
import type { CdcWallet } from './models'

export default function GenerateCdcQr({ wallet, onBack, onPaid }: { wallet: CdcWallet | null; onBack: () => void; onPaid?: () => void }) {
  const [category, setCategory] = useState<'general' | 'supermarket'>('general')
  const [input, setInput] = useState('')
  const [image, setImage] = useState('')
  const [payment, setPayment] = useState<CdcQrPayment | null>(null)
  const [progress, setProgress] = useState<'processing' | 'success' | 'failure' | 'unavailable' | null>(null)
  const [progressMessage, setProgressMessage] = useState('')
  const [transactionId, setTransactionId] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<CdcQrPayment | null>(null)
  const generation = useRef(0)
  const paidCallback = useRef(onPaid)
  useEffect(() => { paidCallback.current = onPaid }, [onPaid])
  // Codes still expire on the server if a network failure prevents cancellation.
  useEffect(() => () => { generation.current++; if (pending.current && ['pending', 'scanned'].includes(pending.current.status)) void cancelCdcQr(pending.current.token).catch(() => {}) }, [])
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  const linked = wallet && wallet.linked !== false
  const expiry = wallet?.[category === 'general' ? 'generalExpiry' : 'supermarketExpiry'] ?? 0
  const balance = linked && expiry > now ? wallet[category === 'general' ? 'generalCents' : 'supermarketCents'] : 0
  const result = cdcDisplayPayload(input, balance, category)
  const validation = input && 'error' in result ? result.error : ''
  const expired = Boolean(payment && ['pending', 'scanned'].includes(payment.status) && payment.expiresAt <= now)
  const ready = payment?.status === 'pending' && !expired && image
  const token = payment?.token
  useEffect(() => {
    if (!token) return
    let stop: (() => void) | undefined
    let current = true
    let settled = false
    const version = generation.current
    try {
      stop = watchCdcQr(auth?.currentUser?.uid ?? '', update => {
        if (!current || settled || generation.current !== version) return
        if (update.token !== token) {
          settled = true; setImage(''); pending.current = null
          setProgressMessage('This QR code was replaced. Check your wallet before generating a new code.'); setProgress('unavailable')
          return
        }
        pending.current = update
        if (update.status === 'scanned') {
          setImage(''); setPayment(update)
          setProgressMessage('The merchant scanned your QR. Waiting for the merchant to confirm payment.'); setProgress('processing')
        } else if (update.status === 'redeemed') {
          settled = true
          setPayment(update); setImage(''); setInput(''); setTransactionId(update.transactionId ?? '')
          setProgressMessage('Your payment is complete. Your receipt is ready.'); setProgress('success')
          paidCallback.current?.()
        } else if (update.status === 'failed' || update.status === 'cancelled') {
          settled = true
          setPayment(update); setImage('')
          setProgressMessage(update.status === 'failed' ? 'The merchant could not complete this payment. Review your wallet and generate a new code.' : 'This QR authorization was cancelled.'); setProgress('failure')
        }
      }, () => {
        if (current && !settled && generation.current === version) {
          setImage(''); setProgressMessage('Payment updates disconnected. Payment status is unavailable. Check your wallet or receipts before trying again. A browser content blocker may be blocking Firebase.'); setProgress('unavailable')
        }
      })
    } catch { queueMicrotask(() => { if (current && !settled && generation.current === version) { setImage(''); setProgressMessage('Payment status is unavailable. Check your wallet or receipts before trying again.'); setProgress('unavailable') } }) }
    return () => { current = false; stop?.() }
  }, [token])
  useEffect(() => {
    if (!expired) return
    queueMicrotask(() => { if (!pending.current || !['pending', 'scanned'].includes(pending.current.status)) return; setImage(''); setProgressMessage('This QR code has expired. Check your receipts before generating a new code.'); setProgress('unavailable') })
  }, [expired])
  function clearCode() {
    generation.current++
    if (pending.current && ['pending', 'scanned'].includes(pending.current.status)) void cancelCdcQr(pending.current.token).catch(() => {})
    pending.current = null; setPayment(null); setImage(''); setBusy(false); setProgress(null); setProgressMessage(''); setTransactionId('')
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
      if (generation.current === version) { setProgressMessage(reason instanceof Error ? reason.message : 'QR could not be generated. Please retry.'); setProgress('failure') }
    } finally { if (generation.current === version) setBusy(false) }
  }
  function selectCategory(value: typeof category) {
    if (value === category) return
    clearCode(); setCategory(value); setInput('')
  }
  if (progress) return <QrRedemptionProgress key={progress} state={progress} message={progressMessage} transactionId={transactionId} onBack={clearCode} onClose={onBack} returnLabel="Return to Wallet" />
  return <section className="qrpayment-screen qr-generate-screen">
    <header className="qr-wallet-header">
      <button className="qr-wallet-icon" type="button" aria-label="Back to Wallet" onClick={onBack}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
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
      {ready && <div className="qr-generate-code">
        <p>Show QR Code to Merchant to redeem.</p>
        <img src={image} width="240" height="240" alt={`${category === 'general' ? 'General' : 'Supermarket'} CDC QR code, simulated`} />
        <strong>SGD <SimulatedValue label="" cents={payment.amountCents} /></strong>
        <small>Expires in {Math.max(0, Math.ceil((payment.expiresAt - now) / 1000))} seconds. Redeem once.</small>
      </div>}
      {expired && <p role="status">This QR code has expired. Generate a new code.</p>}
      <label htmlFor="qr-display-amount">CDC Amount to Redeem: (SGD)</label>
      <input disabled={!linked || balance === 0} id="qr-display-amount" inputMode="decimal" placeholder="0.00" value={input} aria-invalid={Boolean(validation)} aria-describedby={validation ? 'qr-amount-error' : undefined} onChange={event => { clearCode(); setInput(event.target.value) }} />
      {validation && <p key={validation} id="qr-amount-error" role="alert" className="qr-inline-alert">{validation}</p>}
      <p className="qr-generate-consent">Generate a QR to authorize a merchant to redeem this simulated amount.</p>
      <button type="button" aria-busy={busy} disabled={busy || !linked || !input || Boolean(validation)} onClick={() => void generate()}>{busy && <span className="qr-link-spinner" aria-hidden="true" />}{busy ? 'Generating QR code…' : ready ? 'Regenerate QR' : 'Generate QR'}</button>
    </div>
  </section>
}
