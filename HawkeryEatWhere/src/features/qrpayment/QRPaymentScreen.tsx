import { useCallback, useEffect, useState } from 'react'
import { auth } from '../../lib/firebase'
import { listWalletEvents, readWallet, unlinkHouseholdWallet } from './cdcWalletService'
import { listTransactions, readReceipt } from './transactionService'
import type { CdcWallet, DigitalReceipt, PaymentTransaction, WalletEvent } from './models'
import CdcWalletView from './CdcWalletView'
import GenerateCdcQr from './GenerateCdcQr'
import ScanAndPay from './ScanAndPay'
import ErrorPopup from './ErrorPopup'
import PaymentReceipt from './PaymentReceipt'
import LinkCdcWallet from './LinkCdcWallet'
import { readDefaultPaymentMethod, saveDefaultPaymentMethod } from './paymentPreferencesService'
import type { PaymentMethod } from './paymentMethods'
import './qrpayment.css'

function QRPaymentScreen({ onBack, initialMode = 'pay' }: { onBack?: () => void; initialMode?: 'pay' | 'wallet' }) {
  const uid = auth?.currentUser?.uid ?? ''
  const [mode, setMode] = useState<'pay' | 'generate' | 'wallet' | 'receipt' | 'link'>(initialMode)
  const [wallet, setWallet] = useState<CdcWallet | null>(null)
  const [events, setEvents] = useState<WalletEvent[]>([])
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([])
  const [receiptFromWallet, setReceiptFromWallet] = useState(false)
  const [transactionsLoaded, setTransactionsLoaded] = useState(false)
  const [savedPreference, setSavedPreference] = useState<{ uid: string; method: PaymentMethod | null } | null>(null)
  const defaultPaymentMethod = savedPreference?.uid === uid ? savedPreference.method : null
  const [preferenceLoading, setPreferenceLoading] = useState(true)
  const [savingPreference, setSavingPreference] = useState(false)
  const [preferenceError, setPreferenceError] = useState('')
  const [preferenceMessage, setPreferenceMessage] = useState('')
  const [preferenceRetry, setPreferenceRetry] = useState(0)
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
    setTransactionsLoaded(results[2].status === 'fulfilled')
    if (results[2].status === 'fulfilled') setTransactions(results[2].value)
    setError(results.some(result => result.status === 'rejected') ? 'Some payment records could not be loaded. Retry to retrieve them.' : '')
    setLoading(false)
  }, [uid])
  useEffect(() => { void Promise.resolve().then(refresh) }, [refresh])
  useEffect(() => {
    let active = true
    void readDefaultPaymentMethod(uid).then(method => {
      if (active) { setSavedPreference({ uid, method }); setPreferenceError('') }
    }).catch(() => { if (active) setPreferenceError('Your default payment method could not be loaded. You can still choose one at checkout.') })
      .finally(() => { if (active) setPreferenceLoading(false) })
    return () => { active = false }
  }, [uid, preferenceRetry])
  async function savePreference(method: PaymentMethod) {
    setSavingPreference(true); setPreferenceError(''); setPreferenceMessage('')
    try {
      await saveDefaultPaymentMethod(uid, method)
      setSavedPreference({ uid, method }); setPreferenceMessage('Default payment method saved.')
    } catch { setPreferenceError('Your default payment method could not be saved. Please retry.') }
    finally { setSavingPreference(false) }
  }
  function closeReceipt() {
    if (receiptFromWallet) { setMode('wallet'); void refresh() }
    else onBack?.()
  }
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
  const finishLink = useCallback(() => { setLinkPromptDismissed(true); setMode(initialMode); void refresh() }, [refresh, initialMode])
  function dismissLink() {
    try { localStorage.setItem(`hew-cdc-link-dismissed-${uid}`, 'true') }
    catch { /* Storage may be disabled by browser privacy settings. */ }
    setLinkPromptDismissed(true)
    setMode(initialMode)
  }
  if (mode === 'link' || (mode === 'pay' && walletLoaded && !wallet && !linkPromptDismissed)) {
    return <LinkCdcWallet returnToWallet={initialMode === 'wallet'} onLinked={handleLinked} onDone={finishLink} onCancel={dismissLink} />
  }
  if (mode === 'receipt') {
    if (receipt) return <PaymentReceipt receipt={receipt} onHome={closeReceipt} returnLabel={receiptFromWallet ? 'Return to Wallet' : 'Return to Home'} />
    return <div className="qrpayment-screen qr-completion-screen"><button type="button" aria-label={receiptFromWallet ? 'Return to Wallet' : 'Return to Home'} onClick={closeReceipt}>×</button><h1>Payment complete</h1><p role="status">{receiptLoading ? 'Retrieving your receipt.' : 'Receipt unavailable.'}</p><ErrorPopup message={error} onDismiss={() => setError('')} />{!receiptLoading && <button type="button" onClick={() => { setError(''); void openReceipt(receiptId) }}>Retry receipt</button>}</div>
  }
  if (mode === 'wallet') return <><ErrorPopup message={error} onDismiss={() => setError('')} /><CdcWalletView backLabel={initialMode === 'wallet' ? 'Back to Home' : 'Back to scanner'} defaultPaymentMethod={defaultPaymentMethod} preferenceLoading={preferenceLoading} savingPreference={savingPreference} preferenceError={preferenceError} preferenceMessage={preferenceMessage} onSavePaymentMethod={savePreference} onRetryPreferences={() => { setPreferenceLoading(true); setPreferenceRetry(value => value + 1) }} transactionsLoaded={transactionsLoaded} onRetryTransactions={() => void refresh()} wallet={wallet} events={events} transactions={transactions} loading={loading} walletLoaded={walletLoaded} linking={false} onBack={() => initialMode === 'wallet' ? onBack?.() : setMode('pay')} onUnlink={unlink} onLink={() => setMode('link')} onGenerate={() => { if (wallet) setMode('generate') }} onReceipt={id => { setReceiptFromWallet(true); setMode('receipt'); void openReceipt(id) }} /></>
  if (mode === 'generate') return <GenerateCdcQr wallet={wallet} onPaid={refresh} onBack={() => setMode('wallet')} />
  return <div className="qrpayment-screen qrpayment-fullscreen">
    <ErrorPopup message={error} onDismiss={() => setError('')} />
    <button className="qr-back" type="button" aria-label="Close scanner and return to Home" onClick={() => onBack?.()}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
    <ScanAndPay defaultPaymentMethod={defaultPaymentMethod} fullScreen wallet={wallet} refreshWallet={refreshPaymentWallet} enabled onCommitted={async id => { setReceiptFromWallet(false); setMode('receipt'); await openReceipt(id) }} />
    <button className="qr-wallet-launch" type="button" aria-label="CDC Wallet" title="CDC Wallet" onClick={() => { setMode('wallet'); void refresh() }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7M20 11h-6v6h6M16 14h1" /></svg></button>
  </div>
}
export default QRPaymentScreen
