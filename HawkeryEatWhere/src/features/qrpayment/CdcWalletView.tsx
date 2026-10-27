import { useState } from 'react'
import SimulatedValue from '../../components/SimulatedValue'
import { expiringSoon } from './cdcWalletService'
import CdcCoinJar from './CdcCoinJar'
import GeneralWallet from './GeneralWallet'
import type { PaymentMethod } from './paymentMethods'
import type { CdcWallet, PaymentTransaction, WalletEvent } from './models'

type Props = {
  defaultPaymentMethod?: PaymentMethod | null
  preferenceLoading?: boolean
  savingPreference?: boolean
  preferenceMessage?: string
  preferenceError?: string
  onSavePaymentMethod?: (method: PaymentMethod) => Promise<void>
  onRetryPreferences?: () => void
  transactionsLoaded?: boolean
  onRetryTransactions?: () => void
  wallet: CdcWallet | null
  events: WalletEvent[]
  transactions: PaymentTransaction[]
  loading: boolean
  walletLoaded: boolean
  linking: boolean
  backLabel?: string
  onBack: () => void
  onUnlink: () => Promise<void>
  onLink: () => void
  onGenerate: () => void
  onReceipt: (id: string) => void
}
export default function CdcWalletView({ defaultPaymentMethod = null, preferenceLoading = false, savingPreference = false, preferenceMessage = '', preferenceError = '', onSavePaymentMethod, onRetryPreferences, transactionsLoaded = true, onRetryTransactions, wallet, events, transactions, loading, walletLoaded, linking, backLabel = 'Back to scanner', onBack, onUnlink, onLink, onGenerate, onReceipt }: Props) {
  const [settings, setSettings] = useState(false)
  const [confirmUnlink, setConfirmUnlink] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const [unlinkMessage, setUnlinkMessage] = useState('')
  const [unlinkError, setUnlinkError] = useState('')
  const [allHistory, setAllHistory] = useState(false)
  const [category, setCategory] = useState<'overview' | 'general' | 'supermarket'>('overview')
  const [now] = useState(Date.now)
  const warning = wallet ? expiringSoon(wallet, now) : null
  const categoryName = category === 'general' ? 'General CDC Vouchers' : 'Supermarket CDC Vouchers'
  const expiry = wallet?.[category === 'general' ? 'generalExpiry' : 'supermarketExpiry'] ?? 0
  const remaining = wallet && expiry > now ? wallet[category === 'general' ? 'generalCents' : 'supermarketCents'] : 0
  const deltaField = category === 'general' ? 'generalDeltaCents' : 'supermarketDeltaCents'
  const history = wallet ? events.filter(event => event[deltaField] !== 0) : []
  const credited = history.reduce((total, event) => total + (event.kind === 'credit' ? Math.max(0, event[deltaField]) : 0), 0)
  return <div className="qrpayment-screen qr-wallet-screen qr-wallet">
    <header className="qr-wallet-header">
      <button className="qr-wallet-icon" type="button" aria-label={settings ? 'Back to Wallet' : backLabel} onClick={() => settings ? setSettings(false) : onBack()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
      <h1>{settings ? 'Wallet settings' : 'Wallet'}</h1>
      {!settings && <button className="qr-wallet-icon" type="button" aria-label="Wallet settings" onClick={() => setSettings(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 3-.7 3-2.6 1-2.7-.8-2 3.5 2 2.1v2.4l-2 2.1 2 3.5 2.7-.8 2.6 1L9 22h4l.7-3 2.6-1 2.7.8 2-3.5-2-2.1v-2.4l2-2.1-2-3.5-2.7.8-2.6-1L13 3z" /><circle cx="11" cy="12.5" r="3" /></svg></button>}
    </header>
    {settings ? <section className="qr-wallet-settings">
      <h2>Voucher details</h2>
      <p>Simulated CDC vouchers</p>
      {wallet ? <>
        {(['general', 'supermarket'] as const).map(value => {
          const expiry = wallet[value === 'general' ? 'generalExpiry' : 'supermarketExpiry']
          return <section className="qr-wallet-category-details" key={value}>
            <h3>{value === 'general' ? 'General CDC Vouchers' : 'Supermarket CDC Vouchers'}</h3>
            <p>SGD <SimulatedValue label="" cents={expiry > now ? wallet[value === 'general' ? 'generalCents' : 'supermarketCents'] : 0} /></p>
            <p>{expiry <= now ? 'Expired' : 'Expires'} {new Date(expiry).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
            {warning?.[value] && <p>Expires within 30 days.</p>}
          </section>
        })}
        {confirmUnlink ? <div className="qr-wallet-unlink-confirm">
          <h3>Unlink your CDC wallet?</h3>
          <p className="qr-wallet-unlink-copy">CDC payments and QR generation will be unavailable until you link again. Your past CDC purchases will be kept.</p>
          <button type="button" disabled={unlinking} onClick={async () => {
            setUnlinking(true); setUnlinkError('')
            try { await onUnlink(); setConfirmUnlink(false); setUnlinkMessage('CDC wallet unlinked.') }
            catch { setUnlinkError('Your wallet could not be unlinked. Please try again.') }
            finally { setUnlinking(false) }
          }}>{unlinking ? 'Unlinking wallet…' : 'Confirm unlink'}</button>
          <button className="qr-wallet-unlink-cancel" type="button" disabled={unlinking} onClick={() => { setConfirmUnlink(false); setUnlinkError('') }}>Cancel</button>
          {unlinkError && <p role="alert">{unlinkError}</p>}
        </div> : <button type="button" disabled={loading} onClick={() => setConfirmUnlink(true)}>Unlink CDC Wallet</button>}
      </> : <>
        {unlinkMessage && <p role="status">{unlinkMessage}</p>}
        <p>{loading ? 'Loading wallet.' : walletLoaded ? 'No CDC wallet linked.' : 'Wallet unavailable. Reopen your wallet to retry.'}</p>
        <button type="button" disabled={loading || linking || !walletLoaded} onClick={onLink}>{linking ? 'Linking wallet' : 'Link CDC Wallet'}</button>
      </>}
    </section> : <>
      <div className="qr-wallet-tabs qr-wallet-sections" role="tablist" aria-label="Wallet sections">
        {(['overview', 'general', 'supermarket'] as const).map(value => <button key={value} id={`qr-wallet-tab-${value}`} type="button" role="tab" aria-selected={category === value} aria-controls="qr-wallet-balance" tabIndex={category === value ? 0 : -1} onClick={() => { setCategory(value); setAllHistory(false) }} onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const tabs = ['overview', 'general', 'supermarket'] as const
          const next = event.key === 'Home' ? 'overview' : event.key === 'End' ? 'supermarket' : tabs[(tabs.indexOf(value) + (event.key === 'ArrowRight' ? 1 : 2)) % tabs.length]
          setCategory(next); setAllHistory(false)
          document.getElementById(`qr-wallet-tab-${next}`)?.focus()
        }}>{value === 'overview' ? 'General' : value === 'general' ? 'General CDC' : 'Supermarket CDC'}</button>)}
      </div>
      {category === 'overview' ? <GeneralWallet defaultPaymentMethod={defaultPaymentMethod} preferenceLoading={preferenceLoading} savingPreference={savingPreference} preferenceMessage={preferenceMessage} preferenceError={preferenceError} onSavePaymentMethod={onSavePaymentMethod} onRetryPreferences={onRetryPreferences} transactions={transactions} loading={loading} transactionsLoaded={transactionsLoaded} onRetryTransactions={onRetryTransactions} onReceipt={onReceipt} /> : <>
      <section className="qr-wallet-remaining" aria-label="Remaining CDC vouchers">
        <div id="qr-wallet-balance" className="qr-wallet-balance" role="tabpanel" aria-labelledby={`qr-wallet-tab-${category}`} tabIndex={0}>
        <CdcCoinJar key={category} balance={remaining} credited={credited} />
        {wallet ? <><strong>SGD <SimulatedValue label="" cents={remaining} /></strong><p className="qr-wallet-caption">{categoryName} · Simulated</p><p className="qr-wallet-expiry">{expiry <= now ? 'Expired' : 'Expires'} {new Date(expiry).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })}</p></> : <>
          <p className="qr-wallet-unlinked" role="status">{loading ? 'Loading your CDC wallet…' : walletLoaded ? 'You have not linked your CDC wallet. Click below to link your CDC wallet.' : 'Your CDC wallet is unavailable. Reopen your wallet to retry.'}</p>
          {walletLoaded && !loading && <button type="button" disabled={linking} onClick={onLink}>{linking ? 'Linking wallet' : 'Link CDC Wallet'}</button>}
        </>}
        </div>
        {wallet && <button className="qr-wallet-generate" type="button" disabled={loading} onClick={onGenerate}>Generate CDC QR</button>}
      </section>
      <section className="qr-wallet-history" aria-labelledby="qr-wallet-history-title">
        <h2 id="qr-wallet-history-title">Transaction history</h2>
        <div id="qr-wallet-history-list" className="qr-wallet-history-list" role="region" aria-label="CDC transaction history" tabIndex={0}>
          {loading ? <p role="status">Loading history.</p> : history.length ? <ul>{(allHistory ? history : history.slice(0, 5)).map(event => {
            const transaction = transactions.find(item => item.transactionId === event.reason || item.transactionId === event.id)
            const amount = event[deltaField]
            const content = <><span><strong>{transaction?.merchantName ?? (event.kind === 'credit' ? 'CDC credit' : 'CDC purchase')}</strong><small>{new Date(event.at).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })}</small></span><span className={`qr-wallet-delta ${amount >= 0 ? 'qr-wallet-credit' : 'qr-wallet-spent'}`}>{amount >= 0 ? '+' : '−'} SGD <SimulatedValue label="" cents={Math.abs(amount)} /></span></>
            return <li key={event.id}>{transaction ? <button type="button" onClick={() => onReceipt(transaction.transactionId)}>{content}</button> : <div className="qr-wallet-event">{content}</div>}</li>
          })}</ul> : <p>No CDC activity yet.</p>}
        </div>
        {!loading && history.length > 5 && <button className="qr-wallet-history-toggle" type="button" aria-expanded={allHistory} aria-controls="qr-wallet-history-list" onClick={() => setAllHistory(!allHistory)}>{allHistory ? 'View less' : 'View all'}</button>}
      </section>
      </>}
    </>}
  </div>
}
