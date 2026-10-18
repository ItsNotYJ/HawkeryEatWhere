import { useCallback, useEffect, useState } from 'react'
import { auth } from '../../lib/firebase'
import { linkHouseholdWallet, listWalletEvents, readWallet, usesRealPayments } from './cdcWalletService'
import { listTransactions, readReceipt } from './transactionService'
import type { CdcWallet, DigitalReceipt, PaymentTransaction, WalletEvent } from './models'
import CdcWalletView from './CdcWalletView'
import GenerateCdcQr from './GenerateCdcQr'
import ScanAndPay from './ScanAndPay'
import ErrorPopup from './ErrorPopup'
import PaymentReceipt from './PaymentReceipt'
import './qrpayment.css'

function QRPaymentScreen({ onBack }: { onBack?: () => void }) {
  const uid = auth?.currentUser?.uid ?? ''
  const [mode, setMode] = useState<'pay' | 'generate' | 'wallet' | 'receipt'>('pay')
  const [wallet, setWallet] = useState<CdcWallet | null>(null)
  const [events, setEvents] = useState<WalletEvent[]>([])
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([])
  const [receipt, setReceipt] = useState<DigitalReceipt | null>(null)
  const [loading, setLoading] = useState(false)
  const [linking, setLinking] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [receiptId, setReceiptId] = useState('')
  const [receiptLoading, setReceiptLoading] = useState(false)
  const refresh = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([(async () => { const existing = await readWallet(uid); if (!existing && !usesRealPayments) { const linked = await linkHouseholdWallet(); return linked.ok ? linked.result : null } return existing })(), listWalletEvents(uid), listTransactions(uid)])
    if (results[0].status === 'fulfilled') setWallet(results[0].value)
    else setWallet(null)
    if (results[1].status === 'fulfilled') setEvents(results[1].value)
    if (results[2].status === 'fulfilled') setTransactions(results[2].value)
    setError(results.some(result => result.status === 'rejected') ? 'Some payment records could not be loaded. Retry to retrieve them.' : '')
    setLoading(false)
  }, [uid])
  useEffect(() => { void Promise.resolve().then(refresh) }, [refresh])
  async function openReceipt(id: string) {
    setReceipt(null)
    setReceiptId(id)
    setReceiptLoading(true)
    setError('')
    try {
      const result = await readReceipt(uid, id)
      setReceipt(result)
      if (!result) setError('Receipt unavailable. Please retry.')
    } catch { setError('Receipt could not be loaded. Please retry.') }
    finally { setReceiptLoading(false) }
  }
  async function link() {
    setLinking(true)
    const result = await linkHouseholdWallet()
    if (result.ok) { await refresh(); setMessage('Household wallet linked.') }
    else setError('Wallet could not be linked. Try again.')
    setLinking(false)
  }
  if (mode === 'receipt') {
    if (receipt) return <PaymentReceipt receipt={receipt} onHome={() => onBack?.()} />
    return <div className="qrpayment-screen qr-completion-screen"><button type="button" aria-label="Return to Home" onClick={() => onBack?.()}>×</button><h1>Payment complete</h1><p role="status">{receiptLoading ? 'Retrieving your receipt.' : 'Receipt unavailable.'}</p><ErrorPopup message={error} onDismiss={() => setError('')} />{!receiptLoading && <button type="button" onClick={() => { setError(''); void openReceipt(receiptId) }}>Retry receipt</button>}</div>
  }
  if (mode === 'wallet') return <><ErrorPopup message={error} onDismiss={() => setError('')} /><CdcWalletView wallet={wallet} events={events} transactions={transactions} loading={loading} linking={linking} onBack={() => setMode('pay')} onRefresh={() => void refresh()} onLink={() => void link()} onGenerate={() => setMode('generate')} onReceipt={id => { setMode('receipt'); void openReceipt(id) }} /></>
  return <div className={`qrpayment-screen${mode === 'pay' ? ' qrpayment-fullscreen' : ''}`}>
    <ErrorPopup message={error} onDismiss={() => setError('')} />
    <button className="qr-back" type="button" aria-label={mode === 'pay' ? 'Close scanner and return to Home' : 'Back to scanner'} onClick={() => { if (mode === 'pay') onBack?.(); else setMode('pay') }}>{mode === 'pay' ? <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg> : <><span aria-hidden="true">‹</span><span>Back</span></>}</button>
    <div className="qr-page-intro" hidden={mode === 'pay'}>
    <h1 className="home-title">Scan QR payment</h1>
    <p className="qr-simulation-notice">Demo only. No real money moves.</p>
    {!usesRealPayments && <details className="qr-demo-notice"><summary>Local demo mode</summary><p>Payment data resets when this page reloads. Persistent payments require the Firebase Functions configuration.</p></details>}
    <p role="status">{loading ? 'Loading payment records.' : message}</p>
    <button className="qr-refresh" type="button" disabled={loading} onClick={() => void refresh()}>Refresh payment records</button>
    </div>
    <div hidden={mode === 'pay'} className="qr-mode-switch" role="group" aria-label="QR payment mode">
      <button type="button" aria-pressed={mode === 'pay'} onClick={() => setMode('pay')}>Scan and pay</button>
      <button type="button" aria-pressed={mode === 'generate'} onClick={() => setMode('generate')}>Generate CDC QR</button>
    </div>
    <div hidden={mode !== 'pay'}><ScanAndPay fullScreen wallet={wallet} enabled={mode === 'pay'} onCommitted={async id => { setMode('receipt'); await openReceipt(id) }} /></div>
    <button className="qr-wallet-launch" hidden={mode !== 'pay'} type="button" onClick={() => { setMode('wallet'); void refresh() }}>CDC Wallet</button>
    <div hidden={mode !== 'generate'}><GenerateCdcQr wallet={wallet} /></div>

  </div>
}
export default QRPaymentScreen
