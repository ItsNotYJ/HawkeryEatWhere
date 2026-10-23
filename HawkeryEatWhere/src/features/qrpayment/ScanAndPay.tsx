import { useEffect, useRef, useState } from 'react'
import SimulatedValue from '../../components/SimulatedValue'
import { getOperations } from '../../contract/provider'
import type { CommitInput, PurchasePayload } from '../../contract/featureInterfaces'
import MerchantScanner from './MerchantScanner'
import { merchantSeed, type Merchant } from './merchantSeed'
import { auth } from '../../lib/firebase'
import { readPendingPurchase, savePendingPurchase } from './pendingPurchase'
import type { CdcWallet } from './models'
import { formatCentsToSgd, parseSgdToCents, POINTS_PER_SGD, TRANSACTION_LIMIT_CENTS, validateAllocation } from './money'
import ErrorPopup from './ErrorPopup'
import ConfirmPaymentSlider from './ConfirmPaymentSlider'

type Props = { fullScreen?: boolean; wallet: CdcWallet | null; refreshWallet: () => Promise<CdcWallet | null>; enabled: boolean; onCommitted: (transactionId: string) => Promise<void> }
export default function ScanAndPay({ fullScreen = false, wallet: initialWallet, refreshWallet, enabled, onCommitted }: Props) {
  const uid = auth?.currentUser?.uid ?? ''
  const [wallet, setWallet] = useState(initialWallet)
  const [pending, setPending] = useState<CommitInput<PurchasePayload> | null>(() => readPendingPurchase(uid))
  const [merchant, setMerchant] = useState<Merchant | null>(() => merchantSeed.find(m => m.id === pending?.payload.merchantId) ?? null)
  const [stage, setStage] = useState<'scan' | 'merchant' | 'entry' | 'payment' | 'summary'>(pending ? 'summary' : 'scan')
  const [panel, setPanel] = useState<'method' | 'limit' | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<'Apple Pay' | 'PayNow' | 'Card' | null>(null)
  const [amount, setAmount] = useState('')
  const [limit, setLimit] = useState(formatCentsToSgd(TRANSACTION_LIMIT_CENTS))
  const [general, setGeneral] = useState('0')
  const [supermarket, setSupermarket] = useState('0')
  const [summary, setSummary] = useState<PurchasePayload | null>(pending?.payload ?? null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const committing = useRef(false)
  const voucherCents = 0
  const zeroOrMoney = (input: string) => /^0+(\.0{1,2})?$/.test(input.trim()) ? { ok: true as const, cents: 0 } : parseSgdToCents(input, Number.MAX_SAFE_INTEGER)

  function purchaseTotal() {
    const configured = parseSgdToCents(limit, 9_999_999)
    if (!configured.ok) { setError('Enter a transaction limit from SGD 0.01 to SGD 99,999.99.'); return null }
    const total = parseSgdToCents(amount, configured.cents)
    if (!total.ok) {
      setError(total.reason === 'too_many_dp' ? 'At most two decimal places are allowed.' : total.reason === 'over_limit' ? 'Amount exceeds the transaction limit.' : 'Amount must be greater than zero.')
      return null
    }
    return { total: total.cents, limit: configured.cents }
  }
  async function checkWallet() {
    const current = await refreshWallet()
    setWallet(current)
    return current
  }
  async function enterPayment() {
    if (busy || !purchaseTotal()) return
    setBusy(true); setMessage('Checking CDC balance.')
    try { await checkWallet(); setStage('payment'); setError('') }
    catch { setWallet(null); setError('Your CDC balance could not be checked. Please retry.') }
    finally { setBusy(false); setMessage('') }
  }
  async function review() {
    if (busy) return
    const checked = purchaseTotal()
    if (!checked) return
    const total = { cents: checked.total }, configured = { cents: checked.limit }
    const g = zeroOrMoney(general), s = zeroOrMoney(supermarket)
    const o = { ok: true as const, cents: paymentMethod && g.ok && s.ok ? Math.max(0, total.cents - g.cents - s.cents) : 0 }
    if (!g.ok || !s.ok || !o.ok) { setError('Allocation parts must be nonnegative whole cents, entered with at most two decimal places.'); return }
    let current: CdcWallet | null
    setBusy(true); setMessage('Checking CDC balance.')
    try { current = await checkWallet() }
    catch { setWallet(null); setError('Your CDC balance could not be checked. Please retry.'); return }
    finally { setBusy(false); setMessage('') }
    const now = Date.now()
    const availableGeneral = current && current.generalExpiry > now ? current.generalCents : 0
    const availableSupermarket = current && current.supermarketExpiry > now ? current.supermarketCents : 0
    if (g.cents > availableGeneral || s.cents > availableSupermarket) { setError('CDC amount exceeds the eligible balance.'); return }
    if (g.cents + s.cents > total.cents) { setError('CDC amount exceeds the purchase total.'); return }
    const allocation = { generalCents: g.cents, supermarketCents: s.cents, voucherCents, otherCents: o.cents, cashCents: total.cents - g.cents - s.cents - voucherCents - o.cents }
    if (!validateAllocation(total.cents, allocation)) { setError('Allocation must equal the purchase total. Reduce the applied amounts.'); return }
    if (total.cents - g.cents - s.cents > 0 && !paymentMethod) { setError('Select a payment method for the remaining amount.'); return }
    if (!merchant || (!merchant.isSupermarket && s.cents > 0)) { setError('Supermarket vouchers apply only to supermarket merchants.'); return }
    setSummary({ merchantId: merchant.id, amountCents: total.cents, transactionLimitCents: configured.cents, allocation })
    setError(''); setStage('summary')
  }
  async function confirm() {
    if (!summary || committing.current) return
    committing.current = true; setBusy(true); setMessage('Checking CDC balance.')
    // Pending retries keep their identifier because a previous attempt may already have committed.
    try {
      const current = await checkWallet()
      const now = Date.now()
      if (!pending && (summary.allocation.generalCents > (current && current.generalExpiry > now ? current.generalCents : 0) || summary.allocation.supermarketCents > (current && current.supermarketExpiry > now ? current.supermarketCents : 0))) {
        setGeneral('0'); setSupermarket('0'); setSummary(null); setStage('payment')
        setError('Your CDC balance changed. Review your payment amounts before confirming again.')
        committing.current = false; setBusy(false); setMessage(''); return
      }
    } catch {
      setWallet(null)
      if (!pending) {
        setError('Your CDC balance could not be checked. Please retry.')
        committing.current = false; setBusy(false); setMessage(''); return
      }
    }
    setMessage('Processing payment.')
    const input = pending ?? { requestId: crypto.randomUUID(), payload: summary }
    savePendingPurchase(uid, input)
    setPending(input)
    let outcome
    try { outcome = await getOperations().commitSimulatedPurchase(input) }
    catch { outcome = { ok: false as const, error: { kind: 'internal' as const } } }
    if (outcome.ok) {
      const id = outcome.result.transactionId
      setPending(null); savePendingPurchase(uid, null); setSummary(null); setMerchant(null); setStage('scan'); setAmount(''); setGeneral('0'); setSupermarket('0'); setPaymentMethod(null)
      setMessage('Payment completed.')
      try { await onCommitted(id) } catch { setError('Purchase completed. Reload transaction history to retrieve the receipt.') }
    } else { setMessage(''); setError(`Purchase not completed, ${outcome.error.kind}. Retry uses the same request identifier.`) }
    committing.current = false; setBusy(false)
  }
  const displayedTotal = parseSgdToCents(amount, Number.MAX_SAFE_INTEGER)
  const displayedGeneral = zeroOrMoney(general), displayedSupermarket = zeroOrMoney(supermarket)
  const remaining = displayedTotal.ok && displayedGeneral.ok && displayedSupermarket.ok ? Math.max(0, displayedTotal.cents - displayedGeneral.cents - displayedSupermarket.cents - voucherCents) : 0
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer) }, [])
  const generalBalance = wallet && wallet.generalExpiry > now ? wallet.generalCents : 0
  const supermarketBalance = wallet && merchant?.isSupermarket && wallet.supermarketExpiry > now ? wallet.supermarketCents : 0
  const eligibleBalance = generalBalance + supermarketBalance
  const cdcApplied = displayedGeneral.ok && displayedSupermarket.ok ? displayedGeneral.cents + displayedSupermarket.cents : 0
  return <section className="qr-pay" data-stage={stage} aria-busy={busy}>
    <ErrorPopup message={error} onDismiss={() => setError('')} />
    {stage !== 'entry' && stage !== 'payment' && stage !== 'summary' && <p role="status">{message}</p>}
    {stage === 'scan' && enabled && <MerchantScanner fullScreen={fullScreen} onMerchant={selected => { setMerchant(selected); setSupermarket('0'); setStage('merchant'); setError('') }} />}
    {stage === 'merchant' && merchant && <section className="qr-merchant-confirm">
      <h2>Confirm merchant</h2><p className="qr-subtitle">Check that you are paying the right stall.</p><div className="qr-merchant-card"><span className="qr-merchant-icon" aria-hidden="true">✓</span><div><h3>{merchant.name}</h3><p>Stall {merchant.stallNumber}, {merchant.centreId}</p></div></div>
      {merchant.isSupermarket && <p>Supermarket merchant</p>}
      <button type="button" onClick={() => setStage('entry')}>Confirm merchant</button>
      <button type="button" onClick={() => setStage('scan')}>Cancel</button>
    </section>}
    {(stage === 'entry' || stage === 'payment') && merchant && <section className="qr-checkout">
      <header className="qr-checkout-header"><button type="button" className="qr-checkout-back" aria-label="Back one step" onClick={() => { if (panel) setPanel(null); else setStage(stage === 'payment' ? 'entry' : 'scan'); setError('') }}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button><h2>{panel === 'method' ? 'Payment method' : panel === 'limit' ? 'Transaction limit' : 'Checkout'}</h2></header>
      <p role="status">{message}</p>
      {!panel && <div className="qr-checkout-merchant"><span className="qr-checkout-shop" aria-hidden="true">▤</span><div><p>You’re paying at</p><h3>{merchant.name}</h3><p>Stall {merchant.stallNumber} · {merchant.centreId}</p></div></div>}
      {stage === 'entry' && !panel && <form className="qr-amount-step" onSubmit={event => { event.preventDefault(); void enterPayment() }}>
        <label htmlFor="purchase-amount">Order amount, SGD</label>
        <div className="qr-order-input"><span aria-hidden="true">S$</span><input id="purchase-amount" aria-label="Purchase total, SGD" inputMode="decimal" placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value)} /></div>
        <p className="qr-checkout-notice">Demo only. No real money moves.</p>
        <button className="qr-limit-action" type="button" onClick={() => setPanel('limit')}>Transaction limit, SGD {limit}</button>
        <footer className="qr-checkout-footer"><button type="submit" disabled={busy}>Confirm amount</button></footer>
      </form>}
      {stage === 'payment' && !panel && <div className="qr-payment-step">
        <button className="qr-order-display" type="button" onClick={() => setStage('entry')}><span>Order amount</span><strong>SGD <SimulatedValue label="" cents={displayedTotal.ok ? displayedTotal.cents : 0} /></strong><span>Edit amount</span></button>
        <div className="qr-checkout-options">
          <div className="qr-checkout-row qr-cdc-row"><span className="qr-option-icon" aria-hidden="true">◎</span><div><strong>CDC vouchers</strong><small>Available, SGD <SimulatedValue label="" cents={eligibleBalance} /></small></div><button className="qr-toggle" type="button" role="switch" aria-label="Use CDC vouchers" aria-checked={cdcApplied > 0} disabled={busy || (eligibleBalance === 0 && cdcApplied === 0)} onClick={() => {
            if (cdcApplied > 0) { setGeneral('0'); setSupermarket('0') }
            else { const use = Math.min(eligibleBalance, Math.max(0, (displayedTotal.ok ? displayedTotal.cents : 0) - voucherCents)); const g = Math.min(generalBalance, use); setGeneral(formatCentsToSgd(g)); setSupermarket(formatCentsToSgd(use - g)) }
          }}><span /></button></div>

        </div>
        <button type="button" className="qr-checkout-row qr-method-row" onClick={() => { setPanel('method'); setError('') }}><span>{paymentMethod ?? 'Select payment methods'}</span><span aria-hidden="true">›</span></button>
        <p className="qr-checkout-notice">Demo only. No real money moves.</p>
        <footer className="qr-checkout-footer"><div><span>CDC applied</span><SimulatedValue label="" cents={cdcApplied + voucherCents} /></div><div><strong>Remaining to pay, SGD</strong><SimulatedValue label="" cents={remaining} /></div><button type="button" disabled={busy} onClick={() => void review()}>Review purchase</button></footer>
      </div>}
      {panel === 'method' && <div className="qr-checkout-panel"><p>Select how to cover the remaining amount.</p><div className="qr-method-choices">{(['Apple Pay', 'PayNow', 'Card'] as const).map(method => <button type="button" key={method} aria-pressed={paymentMethod === method} onClick={() => { setPaymentMethod(method); setPanel(null); setError('') }}><span>{method}</span><span aria-hidden="true">{paymentMethod === method ? '✓' : '›'}</span></button>)}</div><p className="qr-checkout-notice">Demo only. No real money moves.</p></div>}
      {panel === 'limit' && <div className="qr-checkout-panel"><label htmlFor="purchase-limit">Transaction limit, SGD</label><input id="purchase-limit" inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} /><footer className="qr-checkout-footer"><button type="button" onClick={() => { const result = parseSgdToCents(limit, 9_999_999); if (result.ok) { setPanel(null); setError('') } else setError('Enter a valid transaction limit up to SGD 99,999.99.') }}>Save limit</button></footer></div>}
    </section>}
    {stage === 'summary' && summary && <section className="qr-review qr-confirm-screen">
      <header className="qr-checkout-header"><button type="button" className="qr-checkout-back" aria-label="Back to payment" disabled={busy || Boolean(pending)} onClick={() => { setStage('payment'); setError('') }}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button><h2>Confirm payment</h2></header>
      <div className="qr-confirm-content"><p role="status">{message}</p><div className="qr-review-total"><span>Total, SGD</span><SimulatedValue label="" cents={summary.amountCents} /><p>{merchant?.name} · {merchant?.stallNumber}</p></div>
      <h3>Payment breakdown</h3><dl>{Object.entries({ 'CDC vouchers': summary.allocation.generalCents + summary.allocation.supermarketCents, [paymentMethod ?? 'Other payment']: summary.allocation.otherCents, ...(summary.allocation.cashCents > 0 ? { Cash: summary.allocation.cashCents } : {}) }).map(([label, cents]) => <div key={label}><dt>{label}</dt><dd>SGD <SimulatedValue label="" cents={cents} /></dd></div>)}</dl>
      <p className="qr-points">✦ +{Math.floor(summary.amountCents * POINTS_PER_SGD / 100)} Hawker Points</p>
      <p className="qr-checkout-notice">Demo only. No real money moves.</p>
      <footer className="qr-checkout-footer"><ConfirmPaymentSlider busy={busy} retry={Boolean(pending)} onConfirm={() => void confirm()} /></footer></div>
    </section>}
  </section>
}
