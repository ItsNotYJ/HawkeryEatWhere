import { useCallback, useEffect, useState } from 'react'
import { auth } from '../../lib/firebase'
import { listWalletEvents, readWallet, unlinkHouseholdWallet, usesRealPayments } from './cdcWalletService'
import { listTransactions, readReceipt } from './transactionService'
import type { CdcWallet, DigitalReceipt, PaymentTransaction, WalletEvent } from './models'
import CdcWalletView from './CdcWalletView'
import GenerateCdcQr from './GenerateCdcQr'
import ScanAndPay from './ScanAndPay'
import ErrorPopup from './ErrorPopup'
import PaymentReceipt from './PaymentReceipt'
import LinkCdcWallet from './LinkCdcWallet'
import './qrpayment.css'

function QRPaymentScreen({ onBack }: { onBack?: () => void }) {
  const uid = auth?.currentUser?.uid ?? ''
  const [mode, setMode] = useState<'pay' | 'generate' | 'wallet' | 'receipt' | 'link'>('pay')
  const [wallet, setWallet] = useState<CdcWallet | null>(null)
  const [events, setEvents] = useState<WalletEvent[]>([])
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([])
  const [receipt, setReceipt] = useState<DigitalReceipt | null>(null)
  const [loading, setLoading] = useState(false)
  const [walletLoaded, setWalletLoaded] = useState(false)
  const [linkPromptDismissed, setLinkPromptDismissed] = useState(() => {
    if (import.meta.env.VITE_FORCE_CDC_LINK_PROMPT === 'true') return false
    try { return localStorage.getItem(`hew-cdc-link-dismissed-${uid}`) === 'true' }
    catch { return false }
  })
  const [error, setError] = useState('')
  const [receiptId, setReceiptId] = useState('')
  const [receiptLoading, setReceiptLoading] = useState(false)
  const refresh = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([readWallet(uid), listWalletEvents(uid), listTransactions(uid)])
    setWalletLoaded(results[0].status === 'fulfilled')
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
  const refreshPaymentWallet = useCallback(async () => {
    try {
      const current = await readWallet(uid)
      setWallet(current); setWalletLoaded(true)
      if (!current) setLinkPromptDismissed(true)
      return current
    } catch {
      setWallet(null); setWalletLoaded(false)
      throw new Error('Your CDC balance could not be checked. Please retry.')
    }
  }, [uid])
  async function unlink() {
    const result = await unlinkHouseholdWallet()
    if (!result.ok) throw new Error('Wallet unlink failed')
    setWallet(null); setEvents([]); setWalletLoaded(true)
    setLinkPromptDismissed(true)
    try { localStorage.setItem(`hew-cdc-link-dismissed-${uid}`, 'true') }
    catch { /* Storage may be disabled by browser privacy settings. */ }
  }
  const handleLinked = useCallback((linkedWallet: CdcWallet) => { setWallet(linkedWallet); setMode('link') }, [])
  const finishLink = useCallback(() => { setLinkPromptDismissed(true); setMode('pay'); void refresh() }, [refresh])
  function dismissLink() {
    try { localStorage.setItem(`hew-cdc-link-dismissed-${uid}`, 'true') }
    catch { /* Storage may be disabled by browser privacy settings. */ }
    setLinkPromptDismissed(true)
    setMode('pay')
  }
  if (mode === 'link' || (mode === 'pay' && walletLoaded && !wallet && !linkPromptDismissed)) {
    return <LinkCdcWallet onLinked={handleLinked} onDone={finishLink} onCancel={dismissLink} />
  }
  if (mode === 'receipt') {
    if (receipt) return <PaymentReceipt receipt={receipt} onHome={() => onBack?.()} />
    return <div className="qrpayment-screen qr-completion-screen"><button type="button" aria-label="Return to Home" onClick={() => onBack?.()}>×</button><h1>Payment complete</h1><p role="status">{receiptLoading ? 'Retrieving your receipt.' : 'Receipt unavailable.'}</p><ErrorPopup message={error} onDismiss={() => setError('')} />{!receiptLoading && <button type="button" onClick={() => { setError(''); void openReceipt(receiptId) }}>Retry receipt</button>}</div>
  }
  if (mode === 'wallet') return <><ErrorPopup message={error} onDismiss={() => setError('')} /><CdcWalletView wallet={wallet} events={events} transactions={transactions} loading={loading} walletLoaded={walletLoaded} linking={false} onBack={() => setMode('pay')} onUnlink={unlink} onLink={() => setMode('link')} onGenerate={() => { if (wallet) setMode('generate') }} onReceipt={id => { setMode('receipt'); void openReceipt(id) }} /></>
  return <div className={`qrpayment-screen${mode === 'pay' ? ' qrpayment-fullscreen' : ''}`}>
    <ErrorPopup message={error} onDismiss={() => setError('')} />
    <button className="qr-back" type="button" aria-label={mode === 'pay' ? 'Close scanner and return to Home' : 'Back to CDC wallet'} onClick={() => { if (mode === 'pay') onBack?.(); else setMode('wallet') }}>{mode === 'pay' ? <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg> : <><span aria-hidden="true">‹</span><span>Back</span></>}</button>
    <div className="qr-page-intro" hidden={mode === 'pay'}>
    <h1 className="home-title">Scan QR payment</h1>
    <p className="qr-simulation-notice">Demo only. No real money moves.</p>
    {!usesRealPayments && <details className="qr-demo-notice"><summary>Local demo mode</summary><p>Payment data resets when this page reloads. Persistent payments require the Firebase Functions configuration.</p></details>}
    <p role="status">{loading ? 'Loading payment records.' : ''}</p>
    <button className="qr-refresh" type="button" disabled={loading} onClick={() => void refresh()}>Refresh payment records</button>
    </div>
    <div hidden={mode === 'pay'} className="qr-mode-switch" role="group" aria-label="QR payment mode">
      <button type="button" aria-pressed={mode === 'pay'} onClick={() => setMode('pay')}>Scan and pay</button>
    </div>
    <div hidden={mode !== 'pay'}><ScanAndPay fullScreen wallet={wallet} refreshWallet={refreshPaymentWallet} enabled={mode === 'pay'} onCommitted={async id => { setMode('receipt'); await openReceipt(id) }} /></div>
    <button className="qr-wallet-launch" hidden={mode !== 'pay'} type="button" aria-label="CDC Wallet" title="CDC Wallet" onClick={() => { setMode('wallet'); void refresh() }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7M20 11h-6v6h6M16 14h1" /></svg></button>
    {mode === 'generate' && wallet && <GenerateCdcQr wallet={wallet} />}

  </div>
}
export default QRPaymentScreen
