import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { getOperations } from '../../contract/provider'
import type { CommitInput, PurchasePayload } from '../../contract/featureInterfaces'
import { callableOperations } from '../../contract/callable'
import { loadGeneralVouchers } from '../rewards/voucherPaymentService'
import { loadMembershipTier } from '../rewards/membershipService'
import type { Tier } from '../rewards/rewardsData'
import type { WalletVoucher } from '../rewards/rewardsData'
import VoucherSheet from './VoucherSheet'
import MerchantScanner from './MerchantScanner'
import { merchantSeed, type Merchant } from './merchantSeed'
import { auth } from '../../lib/firebase'
import { readPendingPurchase, savePendingPurchase } from './pendingPurchase'
import type { CdcWallet } from './models'
import { formatCentsToSgd, parseSgdToCents, POINTS_PER_SGD, TRANSACTION_LIMIT_CENTS, validateAllocation } from './money'
import ErrorPopup from './ErrorPopup'
import ConfirmPaymentSlider from './ConfirmPaymentSlider'
import PaymentMethodSheet, { PaymentMethodIcon } from './PaymentMethodSheet'
import type { PaymentMethod } from './paymentMethods'
import PayNowPayment, { type PayNowAuthorization } from './PayNowPayment'

const PaymentProgress = lazy(() => import('./PaymentProgress'))

type Props = { onCameraUnavailable?: () => void; defaultPaymentMethod?: PaymentMethod | null; fullScreen?: boolean; wallet: CdcWallet | null; refreshWallet: () => Promise<CdcWallet | null>; enabled: boolean; onCommitted: (transactionId: string) => Promise<void> }
export default function ScanAndPay({ defaultPaymentMethod = null, fullScreen = false, wallet: initialWallet, refreshWallet, enabled, onCommitted, onCameraUnavailable }: Props) {
  const uid = auth?.currentUser?.uid ?? ''
  const wallet = initialWallet
  const [pending, setPending] = useState<CommitInput<PurchasePayload> | null>(() => readPendingPurchase(uid))
  const [merchant, setMerchant] = useState<Merchant | null>(() => merchantSeed.find(m => m.id === pending?.payload.merchantId) ?? null)
  const [stage, setStage] = useState<'scan' | 'checkout'>(pending ? 'checkout' : 'scan')
  const [vouchers, setVouchers] = useState<WalletVoucher[]>([])
  const [voucherOpen, setVoucherOpen] = useState(false)
  const [voucherId, setVoucherId] = useState(pending?.payload.voucherId ?? '')
  const [voucherLoading, setVoucherLoading] = useState(false)
  const [voucherError, setVoucherError] = useState(false)
  const [voucherAttempt, setVoucherAttempt] = useState(0)
  useEffect(() => {
    if (stage !== 'checkout' || pending) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setVoucherLoading(true); setVoucherError(false)
      void loadGeneralVouchers(uid).then(value => { if (active) setVouchers(value) })
      .catch(() => { if (active) { setVouchers([]); setVoucherError(true) } })
      .finally(() => { if (active) setVoucherLoading(false) })
    })
    return () => { active = false }
  }, [uid, stage, pending, voucherAttempt])
  const [membership, setMembership] = useState<Tier | null>(null)
  const [membershipError, setMembershipError] = useState(false)
  const [membershipAttempt, setMembershipAttempt] = useState(0)
  useEffect(() => {
    if (stage !== 'checkout' || pending) return
    let active = true
    void loadMembershipTier(uid).then(tier => { if (active) { setMembership(tier); setMembershipError(false) } })
      .catch(() => { if (active) { setMembership(null); setMembershipError(true) } })
    return () => { active = false }
  }, [uid, stage, pending, membershipAttempt])
  const [methodOpen, setMethodOpen] = useState(false)
  const [chosenPaymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)
  const paymentMethod = chosenPaymentMethod ?? defaultPaymentMethod
  const [amount, setAmount] = useState(pending ? formatCentsToSgd(pending.payload.amountCents) : '')
  const [useCdc, setUseCdc] = useState(Boolean(pending && pending.payload.allocation.generalCents + pending.payload.allocation.supermarketCents > 0))
  const [cdcAmount, setCdcAmount] = useState(pending ? formatCentsToSgd(pending.payload.allocation.generalCents + pending.payload.allocation.supermarketCents) : '0')
  const [payNowAuthorization, setPayNowAuthorization] = useState<PayNowAuthorization | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [paymentState, setPaymentState] = useState<'processing' | 'success' | 'failure' | null>(null)
  const [completedId, setCompletedId] = useState('')
  const committing = useRef(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  const total = parseSgdToCents(amount)
  const cdc = !useCdc || /^0+(\.0{1,2})?$/.test(cdcAmount.trim()) ? { ok: true as const, cents: 0 } : parseSgdToCents(cdcAmount, Number.MAX_SAFE_INTEGER)
  const generalBalance = wallet && wallet.generalExpiry > now ? wallet.generalCents : 0
  const supermarketBalance = wallet && merchant?.isSupermarket && wallet.supermarketExpiry > now ? wallet.supermarketCents : 0
  const eligibleBalance = generalBalance + supermarketBalance
  const availableVouchers = vouchers.filter(voucher => voucher.expiresAt > now)
  const selectedVoucher = availableVouchers.find(voucher => voucher.voucherId === voucherId)
  const voucherApplied = pending?.payload.allocation.voucherCents ?? (total.ok ? Math.min(selectedVoucher?.faceValueCents ?? 0, total.cents) : 0)
  const cashbackCents = pending?.payload.cashbackCents ?? (total.ok ? Math.floor((total.cents - voucherApplied) * (membership?.cashbackPercent ?? 0) / 100) : 0)
  const discountedTotal = total.ok ? Math.max(0, total.cents - voucherApplied - cashbackCents) : 0
  const cdcApplied = cdc.ok ? cdc.cents : 0
  const remaining = total.ok && cdc.ok ? Math.max(0, discountedTotal - cdc.cents) : 0
  const checkoutKey = JSON.stringify([merchant?.id, amount, useCdc, cdcAmount, voucherId, cashbackCents])
  const validPayNowAmount = total.ok && cdc.ok && cdcApplied <= discountedTotal && cdcApplied <= eligibleBalance && remaining > 0
  const locked = busy || Boolean(pending)
  const validationMessage = !membership && !pending ? membershipError ? 'Membership perks are unavailable. Retry before confirming.' : 'Checking membership perks…' : !total.ok
    ? total.reason === 'empty' ? 'Enter an order amount.' : total.reason === 'too_many_dp' ? 'Use at most two decimal places.' : total.reason === 'over_limit' ? 'Order amount is too high.' : 'Order amount must be greater than zero.'
    : !cdc.ok ? 'Enter a nonnegative CDC amount with at most two decimal places.'
    : voucherId && !selectedVoucher && !pending ? 'Selected voucher is no longer available. Select another voucher or remove it.'
    : cdc.cents > discountedTotal ? 'CDC amount exceeds the order total after voucher discounts.'
    : cdc.cents > eligibleBalance ? `CDC amount exceeds the available SGD ${formatCentsToSgd(eligibleBalance)}.`
    : remaining > 0 && !paymentMethod ? 'Select a payment method for the remaining amount.'
    : remaining > 0 && paymentMethod === 'PayNow' && (payNowAuthorization?.checkoutKey !== checkoutKey || now >= payNowAuthorization.expiresAt) ? 'Complete the simulated PayNow payment before confirming.'
    : ''
  const canConfirm = Boolean(pending) || Boolean(merchant && !validationMessage)


  async function confirm() {
    if (committing.current || !canConfirm) return
    let summary = pending?.payload
    if (!summary) {
      const checked = parseSgdToCents(amount)
      if (!checked.ok) {
        setError(checked.reason === 'too_many_dp' ? 'At most two decimal places are allowed.' : checked.reason === 'over_limit' ? 'Amount exceeds the transaction limit.' : 'Amount must be greater than zero.')
        return
      }
      if (!cdc.ok) { setError('Enter a nonnegative CDC amount with at most two decimal places.'); return }
      if (cdc.cents > discountedTotal) { setError(`CDC amount exceeds the purchase total. Maximum SGD ${formatCentsToSgd(discountedTotal)}.`); return }
      if (!merchant) { setError('Scan a recognised merchant first.'); return }
      if (remaining > 0 && !paymentMethod) { setError('Select a payment method for the remaining amount.'); return }
      if (remaining > 0 && paymentMethod === 'PayNow' && (payNowAuthorization?.checkoutKey !== checkoutKey || Date.now() >= payNowAuthorization.expiresAt)) {
        setError('Complete the simulated PayNow payment with an unexpired QR before confirming.'); return
      }
      const generalCents = Math.min(generalBalance, cdc.cents)
      const allocation = { generalCents, supermarketCents: cdc.cents - generalCents, voucherCents: voucherApplied, otherCents: remaining, cashCents: 0 }
      if (!validateAllocation(checked.cents - cashbackCents, allocation)) { setError('Allocation must equal the purchase total.'); return }
      summary = { merchantId: merchant.id, amountCents: checked.cents, cashbackCents, transactionLimitCents: TRANSACTION_LIMIT_CENTS, allocation, ...(selectedVoucher ? { voucherId: selectedVoucher.voucherId } : {}) }
    }
    committing.current = true; setBusy(true); setPaymentState('processing'); setMessage('Checking your payment details.'); setError('')
    // Pending retries keep their identifier because a previous attempt may already have committed.
    try {
      const current = await refreshWallet()
      const checkedAt = Date.now()
      const availableGeneral = current && current.generalExpiry > checkedAt ? current.generalCents : 0
      const availableSupermarket = current && merchant?.isSupermarket && current.supermarketExpiry > checkedAt ? current.supermarketCents : 0
      if (!pending && (summary.allocation.generalCents > availableGeneral || summary.allocation.supermarketCents > availableSupermarket)) {
        setUseCdc(false); setCdcAmount('0')
        setError(`Your CDC balance changed. Maximum available SGD ${formatCentsToSgd(availableGeneral + availableSupermarket)}. Review your payment amounts before confirming again.`)
        committing.current = false; setBusy(false); setPaymentState('failure'); setMessage(''); return
      }
    } catch {
      if (!pending) {
        setError('Your CDC balance could not be checked. Please retry.')
        committing.current = false; setBusy(false); setPaymentState('failure'); setMessage(''); return
      }
    }
    if (!pending && remaining > 0 && paymentMethod === 'PayNow' && (!payNowAuthorization || Date.now() >= payNowAuthorization.expiresAt)) {
      setError('PayNow QR expired. Generate a new code to continue.')
      committing.current = false; setBusy(false); setPaymentState('failure'); setMessage(''); return
    }
    setMessage('Processing payment.')
    const input = pending ?? { requestId: crypto.randomUUID(), payload: summary }
    savePendingPurchase(uid, input)
    setPending(input)
    let outcome
    try { outcome = await (input.payload.voucherId ? callableOperations : getOperations()).commitSimulatedPurchase(input) }
    catch { outcome = { ok: false as const, error: { kind: 'internal' as const } } }
    if (outcome.ok) {
      setCompletedId(outcome.result.transactionId)
      setPending(null); savePendingPurchase(uid, null)
      setMessage('Your payment is complete. Your receipt is ready.')
      setPaymentState('success')
    } else {
      const reviewRequired = outcome.error.kind === 'conflict' || outcome.error.kind === 'validation'
      if (reviewRequired) { setPending(null); savePendingPurchase(uid, null); setVoucherId(''); setVoucherAttempt(value => value + 1); setMembership(null); setMembershipAttempt(value => value + 1) }
      setMessage(''); setError(reviewRequired ? 'Your membership, voucher or payment amounts changed. Review checkout and confirm again.' : `Purchase not completed, ${outcome.error.kind}. Retry uses the same request identifier.`); setPaymentState('failure')
    }
    committing.current = false; setBusy(false)
  }
  async function openReceipt() {
    if (busy) return
    setBusy(true)
    try {
      await onCommitted(completedId)
      setPaymentState(null); setMerchant(null); setStage('scan'); setVoucherId(''); setAmount(''); setUseCdc(false); setCdcAmount('0'); setPaymentMethod(null); setPayNowAuthorization(null)
    } catch { setMessage('Payment completed. Your receipt could not be opened. Please retry.') }
    finally { setBusy(false) }
  }
  if (paymentState) return <Suspense fallback={<section className="qr-payment-progress"><h2>Processing payment</h2><p role="status">{message}</p></section>}><PaymentProgress key={paymentState} state={paymentState} busy={busy} message={paymentState === 'failure' ? error : message} onReceipt={() => void openReceipt()} onBack={() => { setPaymentState(null); setError(''); setMessage(''); setPayNowAuthorization(null) }} /></Suspense>
  return <section className="qr-pay" data-stage={stage} aria-busy={busy}>
    <ErrorPopup message={error} onDismiss={() => setError('')} />
    {stage === 'scan' && <p role="status">{message}</p>}
    {stage === 'scan' && enabled && <MerchantScanner fullScreen={fullScreen} onCameraUnavailable={onCameraUnavailable} onMerchant={selected => { setMerchant(selected); setUseCdc(false); setCdcAmount('0'); setVoucherId(''); setStage('checkout'); setError('') }} />}
    {stage === 'checkout' && <section className="qr-checkout">
      <header className="qr-checkout-header"><button type="button" className="qr-checkout-back" aria-label="Back to scanner" disabled={locked} onClick={() => { setStage('scan'); setPaymentMethod(null); setAmount(''); setError('') }}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button><h2>Checkout</h2></header>
      {message && <p role="status">{message}</p>}
      <div className="qr-checkout-merchant"><span className="qr-checkout-shop" aria-hidden="true">▤</span><div><p>You’re paying at</p><h3>{merchant?.name ?? pending?.payload.merchantId}</h3><p>Stall {merchant?.stallNumber} · {merchant?.centreId}</p></div></div>
      <div className="qr-checkout-body">
        <fieldset disabled={locked} className="qr-checkout-fields">
          <legend className="sr-only">Order and payment details</legend>
          <label htmlFor="purchase-amount">Order amount, SGD</label>
          <div className="qr-order-input"><span aria-hidden="true">S$</span><input id="purchase-amount" aria-invalid={Boolean(amount && !total.ok)} aria-describedby="checkout-validation" inputMode="decimal" placeholder="0.00" value={amount} onChange={event => { setAmount(event.target.value); setPayNowAuthorization(null) }} /></div>

          <div className="qr-checkout-options">
            <div className="qr-checkout-row qr-cdc-row"><div><strong>CDC vouchers</strong><small>Available, SGD {formatCentsToSgd(eligibleBalance)}</small>{!merchant?.isSupermarket && <small>General CDC only</small>}</div><button className="qr-toggle" type="button" role="switch" aria-label="Use CDC vouchers" aria-checked={useCdc} disabled={locked || (!useCdc && eligibleBalance === 0)} onClick={() => {
              setUseCdc(!useCdc); setPayNowAuthorization(null)
              if (!useCdc) setCdcAmount(formatCentsToSgd(Math.min(eligibleBalance, discountedTotal)))
            }}><span /></button></div>
            {useCdc && <div className="qr-cdc-amount"><label htmlFor="cdc-amount">Use, SGD</label><input id="cdc-amount" aria-invalid={!cdc.ok || cdcApplied > eligibleBalance || (total.ok && cdcApplied > discountedTotal)} aria-describedby="checkout-validation" inputMode="decimal" disabled={locked} value={cdcAmount} onChange={event => { setCdcAmount(event.target.value); setPayNowAuthorization(null) }} /></div>}
          </div>
          <button type="button" className="qr-checkout-row qr-method-row" aria-label="Select general voucher" aria-haspopup="dialog" aria-expanded={voucherOpen} disabled={locked || voucherLoading || voucherError || availableVouchers.length === 0} onClick={() => setVoucherOpen(true)}><span>{pending?.payload.voucherId ? `Voucher applied, SGD ${formatCentsToSgd(voucherApplied)}` : voucherLoading ? 'Loading vouchers…' : voucherError ? 'Vouchers unavailable' : availableVouchers.length ? `You have ${availableVouchers.length} ${availableVouchers.length === 1 ? 'voucher' : 'vouchers'} available` : 'No vouchers available'}{selectedVoucher && <small>{selectedVoucher.title}</small>}</span><span className="qr-method-arrow" aria-hidden="true">⌄</span></button>
          {voucherError && <button type="button" onClick={() => setVoucherAttempt(value => value + 1)}>Retry vouchers</button>}
          {voucherId && !pending && <button type="button" onClick={() => { setVoucherId(''); setPayNowAuthorization(null) }}>Remove voucher</button>}
          <button type="button" className="qr-checkout-row qr-method-row" aria-label="Select payment method" aria-haspopup="dialog" aria-expanded={methodOpen} onClick={() => setMethodOpen(true)}>{paymentMethod && <PaymentMethodIcon method={paymentMethod} />}<span>{paymentMethod ?? (pending ? 'Other payment' : 'Select payment method')}</span><span className="qr-method-arrow" aria-hidden="true">⌄</span></button>
        </fieldset>
        {!pending && paymentMethod === 'PayNow' && validPayNowAmount && <PayNowPayment key={checkoutKey} checkoutKey={checkoutKey} amountCents={remaining} onPaid={setPayNowAuthorization} />}
        {pending && <p role="status">Payment awaiting retry. Order details are locked to prevent a duplicate purchase.</p>}
        <footer className="qr-checkout-footer">
          <div><span>Voucher applied, SGD</span><span>{formatCentsToSgd(voucherApplied)}</span></div>
          {cashbackCents > 0 && <div><span>{membership?.name ?? 'Membership'} cashback applied, SGD</span><span>−{formatCentsToSgd(cashbackCents)}</span></div>}
          {membershipError && !pending && <button type="button" onClick={() => { setMembershipError(false); setMembershipAttempt(value => value + 1) }}>Retry membership</button>}
          <div><span>CDC applied, SGD</span><span>{formatCentsToSgd(cdcApplied)}</span></div>
          <div><strong>Remaining to pay, SGD</strong><strong>{formatCentsToSgd(remaining)}</strong></div>
          <p className="qr-checkout-points">+{Math.floor(((pending?.payload.amountCents ?? (total.ok ? total.cents : 0)) - cashbackCents) * POINTS_PER_SGD / 100)} Hawker Points · Simulated payment</p>
          {!pending && <p id="checkout-validation" className="qr-checkout-validation" role="status">{validationMessage}</p>}
          <ConfirmPaymentSlider disabled={!canConfirm} busy={busy} retry={Boolean(pending)} onConfirm={() => void confirm()} />
        </footer>
      </div>
      <VoucherSheet open={voucherOpen} vouchers={availableVouchers} selectedId={voucherId} onSelect={id => { setVoucherId(id); setVoucherOpen(false); setPayNowAuthorization(null); setUseCdc(false); setCdcAmount('0') }} onClose={() => setVoucherOpen(false)} />
      <PaymentMethodSheet open={methodOpen} selected={paymentMethod} onSelect={method => { if (method !== paymentMethod) setPayNowAuthorization(null); setPaymentMethod(method); setMethodOpen(false) }} onClose={() => setMethodOpen(false)} />
    </section>}
  </section>
}
