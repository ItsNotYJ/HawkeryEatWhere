import { useState } from 'react'
import SimulatedValue from '../../components/SimulatedValue'
import { expiringSoon } from './cdcWalletService'
import type { CdcWallet, PaymentTransaction, WalletEvent } from './models'

type Props = {
  wallet: CdcWallet | null
  events: WalletEvent[]
  transactions: PaymentTransaction[]
  loading: boolean
  linking: boolean
  onBack: () => void
  onRefresh: () => void
  onLink: () => void
  onGenerate: () => void
  onReceipt: (id: string) => void
}
export default function CdcWalletView({ wallet, events, transactions, loading, linking, onBack, onRefresh, onLink, onGenerate, onReceipt }: Props) {
  const [settings, setSettings] = useState(false)
  const [now] = useState(Date.now)
  const warning = wallet ? expiringSoon(wallet, now) : null
  const remaining = wallet ? (wallet.generalExpiry > now ? wallet.generalCents : 0) + (wallet.supermarketExpiry > now ? wallet.supermarketCents : 0) : 0
  return <div className="qrpayment-screen qr-wallet-screen qr-wallet">
    <header className="qr-wallet-header">
      <button className="qr-wallet-icon" type="button" aria-label={settings ? 'Back to CDC wallet' : 'Back to scanner'} onClick={() => settings ? setSettings(false) : onBack()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
      <h1>{settings ? 'Wallet settings' : 'CDC Wallet'}</h1>
      {!settings && <button className="qr-wallet-icon" type="button" aria-label="Wallet settings" onClick={() => setSettings(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 3-.7 3-2.6 1-2.7-.8-2 3.5 2 2.1v2.4l-2 2.1 2 3.5 2.7-.8 2.6 1L9 22h4l.7-3 2.6-1 2.7.8 2-3.5-2-2.1v-2.4l2-2.1-2-3.5-2.7.8-2.6-1L13 3z" /><circle cx="11" cy="12.5" r="3" /></svg></button>}
    </header>
    {settings ? <section className="qr-wallet-settings">
      <h2>Household wallet</h2>
      {wallet ? <><p>{wallet.householdId}</p><p>General CDC, SGD <SimulatedValue label="" cents={wallet.generalCents} /></p><p>Expires {new Date(wallet.generalExpiry).toLocaleDateString()}</p><p>Supermarket CDC, SGD <SimulatedValue label="" cents={wallet.supermarketCents} /></p><p>Expires {new Date(wallet.supermarketExpiry).toLocaleDateString()}</p>{warning?.general && <p>General CDC expires within 30 days.</p>}{warning?.supermarket && <p>Supermarket CDC expires within 30 days.</p>}{(wallet.generalExpiry <= now || wallet.supermarketExpiry <= now) && <p>Expired balances cannot be used.</p>}</> : <><p>No household wallet loaded.</p><button type="button" disabled={loading || linking} onClick={onLink}>{linking ? 'Linking wallet' : 'Link household wallet'}</button></>}
      <button type="button" disabled={loading} onClick={onRefresh}>Refresh wallet</button>
      <button type="button" onClick={onGenerate}>Generate CDC QR</button>
    </section> : <>
      <section className="qr-wallet-remaining" aria-label="Remaining CDC vouchers">
        <p>Remaining CDC vouchers</p>
        {wallet ? <strong>SGD <SimulatedValue label="" cents={remaining} /></strong> : <strong>{loading ? 'Loading…' : 'Unavailable'}</strong>}
      </section>
      <section className="qr-wallet-history" aria-labelledby="qr-wallet-history-title">
        <h2 id="qr-wallet-history-title">Transaction history</h2>
        <div className="qr-wallet-history-list" role="region" aria-label="CDC transaction history" tabIndex={0}>
          {loading ? <p role="status">Loading history.</p> : events.length ? <ul>{events.map(event => {
            const transaction = transactions.find(item => item.transactionId === event.reason || item.transactionId === event.id)
            const amount = event.generalDeltaCents + event.supermarketDeltaCents
            const content = <><span><strong>{transaction?.merchantName ?? (event.kind === 'credit' ? 'CDC credit' : 'CDC purchase')}</strong><small>{new Date(event.at).toLocaleString()}</small></span><span className={event.kind === 'credit' ? 'qr-wallet-credit' : ''}>{amount > 0 ? '+' : '−'} SGD <SimulatedValue label="" cents={Math.abs(amount)} /></span></>
            return <li key={event.id}>{transaction ? <button type="button" onClick={() => onReceipt(transaction.transactionId)}>{content}</button> : <div className="qr-wallet-event">{content}</div>}</li>
          })}</ul> : <p>No CDC activity yet.</p>}
        </div>
      </section>
    </>}
  </div>
}
