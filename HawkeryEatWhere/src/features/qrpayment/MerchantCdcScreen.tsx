import { useRef, useState } from 'react'
import MerchantScanner from './MerchantScanner'
import SimulatedValue from '../../components/SimulatedValue'
import { inspectCdcQr, redeemCdcQr } from './cdcQrService'
import { inspectVoucherQr, redeemVoucherQr } from '../rewards/voucherPaymentService'
import type { VoucherQrPreview } from '../rewards/voucherQrPayload'
import type { CdcQrPreview } from './cdcQrPayload'
import './qrpayment.css'

export default function MerchantCdcScreen({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<'cdc' | 'supermarket'>('cdc')
  const [token, setToken] = useState('')
  const [preview, setPreview] = useState<CdcQrPreview | VoucherQrPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const submitting = useRef(false)
  async function scan(value: string) {
    setToken(value); setBusy(true); setError('')
    try { setPreview(await (mode === 'cdc' ? inspectCdcQr(value) : inspectVoucherQr(value))) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'QR could not be checked. Retry scanning.') }
    finally { setBusy(false) }
  }
  async function redeem() {
    if (submitting.current) return
    submitting.current = true; setBusy(true); setError('')
    try { await (mode === 'cdc' ? redeemCdcQr(token) : redeemVoucherQr(token)); setComplete(true) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Payment could not be completed. Please retry.') }
    finally { submitting.current = false; setBusy(false) }
  }
  return <section className="qrpayment-screen qr-merchant-screen" aria-busy={busy}>
    <header className="qr-wallet-header">
      <button className="qr-wallet-icon" type="button" aria-label="Return to user mode" onClick={onBack}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
      <h1>Merchant mode</h1>
    </header>
    {!token && <div className="qr-wallet-tabs" role="group" aria-label="Merchant mode selection"><button type="button" aria-pressed={mode === 'cdc'} onClick={() => { setMode('cdc'); setError('') }}>CDC merchant</button><button type="button" aria-pressed={mode === 'supermarket'} onClick={() => { setMode('supermarket'); setError('') }}>Supermarket merchant</button></div>}
    <p className="qr-merchant-note">{mode === 'cdc' ? 'Simulated CDC transactions' : 'Simulated supermarket reward vouchers'}</p>
    {!token && (mode === 'cdc' ? <MerchantScanner key={mode} onCdcQr={value => void scan(value)} /> : <MerchantScanner key={mode} onVoucherQr={value => void scan(value)} />)}
    {token && !preview && busy && <p role="status">Checking customer QR…</p>}
    {preview && <div className="qr-merchant-review">
      <h2>{complete ? 'Payment received!' : mode === 'cdc' ? 'Confirm CDC redemption' : 'Confirm voucher redemption'}</h2>
      <p>{'title' in preview ? preview.title : preview.category === 'general' ? 'General CDC' : 'Supermarket CDC'}</p>
      <strong>SGD <SimulatedValue label="" cents={preview.amountCents} /></strong>
      <p>{preview.merchantName}</p>
      {complete ? <p role="status">Simulated transaction complete. The customer has been notified.</p> : <button type="button" disabled={busy} onClick={() => void redeem()}>{busy ? 'Redeeming…' : 'Confirm redemption'}</button>}
    </div>}
    {error && <p role="alert" className="qr-inline-alert">{error}</p>}
    {token && <button type="button" disabled={busy} onClick={() => { setToken(''); setPreview(null); setError(''); setComplete(false) }}>{complete ? 'Scan next customer' : 'Back to scanner'}</button>}
  </section>
}
