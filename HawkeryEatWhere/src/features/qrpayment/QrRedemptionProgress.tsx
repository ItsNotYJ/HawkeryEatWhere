import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { auth } from '../../lib/firebase'
import PaymentReceipt from './PaymentReceipt'
import { readPersistedReceipt } from './transactionService'
import type { DigitalReceipt } from './models'
const PaymentProgress = lazy(() => import('./PaymentProgress'))

export default function QrRedemptionProgress({ state, message, transactionId, onBack, onClose, returnLabel, embedded = false }: {
  state: 'processing' | 'success' | 'failure' | 'unavailable'; message: string; transactionId?: string
  onBack: () => void; onClose: () => void; returnLabel: string; embedded?: boolean
}) {
  const [receipt, setReceipt] = useState<DigitalReceipt | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  async function openReceipt() {
    if (busy) return
    if (!transactionId) { setError('Payment completed. Find its receipt in your transaction history.'); return }
    const uid = auth?.currentUser?.uid ?? ''
    setBusy(true); setError('')
    try {
      const result = await readPersistedReceipt(uid, transactionId)
      if (!active.current || auth?.currentUser?.uid !== uid) return
      if (result) setReceipt(result)
      else setError('Payment completed. The receipt is unavailable. Please retry.')
    } catch { if (active.current) setError('Payment completed. The receipt could not be loaded. Please retry.') }
    finally { if (active.current) setBusy(false) }
  }
  if (receipt) return <PaymentReceipt receipt={receipt} onHome={onClose} returnLabel={returnLabel} embedded={embedded} />
  return <div className="qrpayment-screen qr-redemption-screen"><Suspense fallback={<p role="status">{message}</p>}>
    <PaymentProgress state={state === 'unavailable' ? 'failure' : state} title={state === 'unavailable' ? 'Payment status unavailable' : undefined} message={error || message} busy={busy || state === 'processing'} onReceipt={() => void openReceipt()} onBack={onBack} backLabel="Back to QR" onExit={state === 'processing' || Boolean(error) ? onClose : undefined} exitLabel={state === 'processing' ? 'Cancel QR' : returnLabel} />
  </Suspense></div>
}
