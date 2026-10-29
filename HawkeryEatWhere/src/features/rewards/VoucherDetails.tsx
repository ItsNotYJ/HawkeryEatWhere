import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import QrRedemptionProgress from '../qrpayment/QrRedemptionProgress'
import QRCode from 'qrcode'
import { auth } from '../../lib/firebase'
import { CATALOGUE, type WalletVoucher } from './rewardsData'
import VoucherArtwork from './VoucherArtwork'
import { cancelVoucherQr, createVoucherQr, watchVoucherQr } from './voucherPaymentService'
import type { VoucherQr } from './voucherQrPayload'
import '../qrpayment/qrpayment.css'

export default function VoucherDetails({ voucher, onClose, onUsed }: { voucher: WalletVoucher; onClose: () => void; onUsed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [qrScreen, setQrScreen] = useState(false)
  const [code, setCode] = useState<VoucherQr | null>(null)
  const [image, setImage] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<'processing' | 'success' | 'failure' | 'unavailable' | null>(null)
  const [progressMessage, setProgressMessage] = useState('')
  const [transactionId, setTransactionId] = useState('')
  const [used, setUsed] = useState(voucher.status === 'used')
  const [now, setNow] = useState(Date.now)
  const pending = useRef<VoucherQr | null>(null)
  const generation = useRef(0)
  const usedCallback = useRef(onUsed)
  useEffect(() => { usedCallback.current = onUsed }, [onUsed])
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const element = dialog.current
    element?.showModal()
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    const cancelPending = () => { generation.current++; if (pending.current) void cancelVoucherQr(pending.current.token).catch(() => {}) }
    return () => {
      window.clearInterval(timer)
      cancelPending()
      element?.close(); previous?.focus()
    }
  }, [])
  useEffect(() => {
    if (!code || used) return
    let active = true
    let settled = false
    const version = generation.current
    let stop: (() => void) | undefined
    try {
      stop = watchVoucherQr(auth?.currentUser?.uid ?? '', voucher.voucherId, code.token, (state, id) => {
        if (!active || settled || generation.current !== version) return
        setImage('')
        if (state === 'scanned') {
          setProgressMessage('The supermarket scanned your voucher. Waiting for the merchant to confirm redemption.'); setProgress('processing')
        } else if (state === 'redeemed') {
          settled = true; pending.current = null; setUsed(true); setTransactionId(id ?? '')
          setProgressMessage('Your supermarket voucher was redeemed successfully. Your receipt is ready.'); setProgress('success'); usedCallback.current()
        } else {
          settled = true; pending.current = null
          setProgressMessage(state === 'failed' ? 'The supermarket could not complete this redemption. Review your voucher and generate a new code.' : 'This QR was replaced or cancelled. Check your voucher before trying again.'); setProgress(state === 'failed' ? 'failure' : 'unavailable')
        }
      }, () => { if (active && !settled && generation.current === version) { setImage(''); setProgressMessage('Voucher updates disconnected. Redemption status is unavailable. Check your voucher or receipts before trying again. A browser content blocker may be blocking Firebase.'); setProgress('unavailable') } })
    } catch { queueMicrotask(() => { if (active && !settled && generation.current === version) { setImage(''); setProgressMessage('Voucher status is unavailable. Check your voucher or receipts before trying again.'); setProgress('unavailable') } }) }
    return () => { active = false; stop?.() }
  }, [code, used, voucher.voucherId])
  async function generate() {
    if (busy) return
    const version = ++generation.current
    setProgress(null); setProgressMessage(''); setTransactionId(''); setQrScreen(true); setBusy(true); setImage(''); setCode(null)
    let created: VoucherQr | null = null
    try {
      created = await createVoucherQr(voucher.voucherId)
      if (generation.current !== version) { void cancelVoucherQr(created.token).catch(() => {}); return }
      pending.current = created
      const image = await QRCode.toDataURL(`HEW-VOUCHER:v1:${created.token}`, { width: 280, margin: 4, errorCorrectionLevel: 'M' })
      if (generation.current !== version) return
      setCode(created); setImage(image)
    } catch (reason) {
      if (created) void cancelVoucherQr(created.token).catch(() => {})
      if (generation.current === version) { setProgressMessage(reason instanceof Error ? reason.message : 'Voucher QR could not be generated. Retry.'); setProgress('failure') }
    } finally { if (generation.current === version) setBusy(false) }
  }
  const supermarket = CATALOGUE.some(reward => reward.id === voucher.rewardId && reward.category === 'Supermarket')
  const available = !used && voucher.status === 'available' && voucher.expiresAt > now
  const ready = code && image && code.expiresAt > now && available
  const expired = Boolean(code && !used && (code.expiresAt <= now || voucher.expiresAt <= now))
  useEffect(() => {
    if (!expired) return
    queueMicrotask(() => { if (!pending.current) return; setImage(''); setProgressMessage('QR code expired. Check your voucher or receipts before generating a new code.'); setProgress('unavailable') })
  }, [expired])
  function retryQr() {
    generation.current++
    if (pending.current) void cancelVoucherQr(pending.current.token).catch(() => {})
    pending.current = null; setCode(null); setImage(''); setProgress(null); setProgressMessage(''); setBusy(false)
  }
  return createPortal(<dialog ref={dialog} className="rewards-sheet" aria-labelledby="wallet-voucher-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <button className="rewards-sheet-close" type="button" aria-label="Back to vouchers" onClick={onClose}>×</button>
    {qrScreen ? <section className="voucher-qr-banner" aria-label="Supermarket voucher QR" aria-busy={busy}>
      {progress ? <QrRedemptionProgress key={progress} state={progress} message={progressMessage} transactionId={transactionId} onBack={retryQr} onClose={onClose} returnLabel="Return to vouchers" embedded /> : <>
      <h3>Supermarket voucher QR</h3>
      {busy && <p role="status">Generating your voucher QR…</p>}
      {used && <p role="status">Voucher redeemed successfully. This simulated voucher cannot be used again.</p>}
      {ready && <div className="qr-generate-code"><p>Show this code to the supermarket merchant.</p><img src={image} width="280" height="280" alt={`Simulated ${voucher.title} QR code`} /><small>Expires in {Math.max(0, Math.ceil((code.expiresAt - now) / 1000))} seconds. Redeem once.</small></div>}
      {code && code.expiresAt <= now && !used && <p role="status">QR code expired. Generate a new code.</p>}
      </>}
    </section> : <VoucherArtwork rewardId={voucher.rewardId} valueCents={voucher.faceValueCents} />}
    <h2 id="wallet-voucher-title">{voucher.title}</h2>
    <dl className="rewards-sheet-meta">
      <div><dt>Voucher value</dt><dd>SGD {((voucher.faceValueCents ?? 0) / 100).toFixed(2)}</dd></div>
      <div><dt>Status</dt><dd>{used ? 'Used' : available ? 'Available' : 'Expired'}</dd></div>
      <div><dt>Valid until</dt><dd>{new Date(voucher.expiresAt).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore' })}</dd></div>
    </dl>
    <p>Simulated voucher. Not valid in stores.</p>
    {supermarket && available && !progress && <button className="rewards-primary" type="button" disabled={busy} aria-busy={busy} onClick={() => void generate()}>{busy && <span className="rewards-button-spinner" aria-hidden="true" />}{busy ? 'Generating QR…' : qrScreen ? 'Regenerate QR' : 'Redeem Voucher'}</button>}
    {!supermarket && available && <p>Apply this general voucher at merchant checkout.</p>}
  </dialog>, document.body)
}
