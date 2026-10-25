import { useState } from 'react'
import type { PaymentTransaction } from './models'
import type { PaymentMethod } from './paymentMethods'
import PaymentMethodSheet, { PaymentMethodIcon } from './PaymentMethodSheet'
import { formatCentsToSgd } from './money'

type Props = {
  defaultPaymentMethod: PaymentMethod | null
  preferenceLoading: boolean
  savingPreference: boolean
  preferenceMessage: string
  preferenceError: string
  onSavePaymentMethod?: (method: PaymentMethod) => Promise<void>
  onRetryPreferences?: () => void
  transactions: PaymentTransaction[]
  loading: boolean
  transactionsLoaded: boolean
  onRetryTransactions?: () => void
  onReceipt: (id: string) => void
}

export default function GeneralWallet({ defaultPaymentMethod, preferenceLoading, savingPreference, preferenceMessage, preferenceError, onSavePaymentMethod, onRetryPreferences, transactions, loading, transactionsLoaded, onRetryTransactions, onReceipt }: Props) {
  const [methodOpen, setMethodOpen] = useState(false)
  return <>
    <section id="qr-wallet-balance" className="qr-wallet-default" role="tabpanel" aria-labelledby="qr-wallet-tab-overview">
      <svg className="qr-wallet-card-art" viewBox="0 0 240 148" aria-hidden="true"><rect x="12" y="12" width="216" height="124" rx="16" fill="var(--color-pandan)" /><path d="M12 45h216" stroke="var(--color-paper)" strokeWidth="12" /><rect x="36" y="75" width="30" height="24" rx="5" fill="var(--color-clay)" /><path d="M83 112h49m12 0h28" stroke="var(--color-paper)" strokeWidth="5" strokeLinecap="round" /><path d="M190 80q10 10 0 20m10-27q17 17 0 34" fill="none" stroke="var(--color-paper)" strokeWidth="3" strokeLinecap="round" /></svg>
      <h2>Default payment method</h2>
      <button className="qr-wallet-default-method" type="button" aria-label="Change default payment method" aria-haspopup="dialog" aria-expanded={methodOpen} disabled={preferenceLoading || savingPreference || !onSavePaymentMethod} onClick={() => setMethodOpen(true)}>
        {defaultPaymentMethod && <PaymentMethodIcon method={defaultPaymentMethod} />}<span>{preferenceLoading ? 'Loading payment preference…' : savingPreference ? 'Saving payment preference…' : defaultPaymentMethod ?? 'Choose a payment method'}</span><span aria-hidden="true">⌃</span>
      </button>
      <p className="qr-wallet-default-note">{defaultPaymentMethod ? 'Preselected at checkout. You can change it for each purchase.' : preferenceLoading ? 'Checking your saved payment preference.' : preferenceError ? 'Choose a method here or during checkout while your preference is unavailable.' : 'No default set. Choose a method here or during checkout.'}</p>
      <small>Simulated payment methods</small>
      {preferenceMessage && <p role="status">{preferenceMessage}</p>}
      {preferenceError && <p role="alert">{preferenceError} {onRetryPreferences && <button type="button" onClick={onRetryPreferences}>Retry preference</button>}</p>}
      <PaymentMethodSheet open={methodOpen} selected={defaultPaymentMethod} onSelect={method => { setMethodOpen(false); void onSavePaymentMethod?.(method) }} onClose={() => setMethodOpen(false)} />
    </section>
    <section className="qr-wallet-history" aria-labelledby="qr-wallet-history-title">
      <h2 id="qr-wallet-history-title">Merchant transactions</h2>
      <div className="qr-wallet-history-list" role="region" aria-label="Merchant transaction history" tabIndex={0}>
        {loading ? <p role="status">Loading transactions.</p> : !transactionsLoaded ? <div><p role="status">Transaction history is unavailable.</p>{onRetryTransactions && <button type="button" onClick={onRetryTransactions}>Retry transactions</button>}</div> : transactions.length ? <ul>{transactions.map(transaction => <li key={transaction.transactionId}><button type="button" onClick={() => onReceipt(transaction.transactionId)}>
          <span><strong>{transaction.merchantName}</strong><small>{new Date(transaction.at).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' })}</small></span><span className="qr-wallet-delta qr-wallet-spent">SGD {formatCentsToSgd(transaction.amountCents)}</span>
        </button></li>)}</ul> : <p>No merchant transactions yet.</p>}
      </div>
    </section>
  </>
}
