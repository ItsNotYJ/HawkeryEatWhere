import type { DigitalReceipt } from './models'
import { formatCentsToSgd } from './money'

export default function PaymentReceipt({ receipt, onHome, returnLabel = 'Return to Home', embedded = false }: { receipt: DigitalReceipt; onHome: () => void; returnLabel?: string; embedded?: boolean }) {
  const paidAt = new Date(receipt.at)
  const paymentParts = Object.entries({ 'CDC vouchers': receipt.cdcAppliedCents, 'Other payment': receipt.allocation.otherCents, ...(receipt.allocation.cashCents > 0 ? { Cash: receipt.allocation.cashCents } : {}), ...(receipt.voucherAppliedCents > 0 ? { Voucher: receipt.voucherAppliedCents } : {}) }).filter(([, cents]) => cents > 0)
  return <div className={`qrpayment-screen qr-completion-screen${embedded ? ' qr-completion-embedded' : ''}`}>
    <header className="qr-checkout-header">{!embedded && <button type="button" className="qr-checkout-back" aria-label={returnLabel} onClick={onHome}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>}<h1>Payment complete</h1></header>
    <section className="qr-receipt qr-completion-receipt" aria-label="Digital receipt">
      <header className="qr-receipt-heading">
        <p className="qr-receipt-brand">HawkeryEatWhere</p>
        <h2>{receipt.merchantName}</h2>
        <p>Stall {receipt.stallNumber} · {receipt.centreId}</p>
        <p className="qr-receipt-date"><time dateTime={paidAt.toISOString()}>{paidAt.toLocaleString('en-SG', { timeZone: 'Asia/Singapore', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })} SGT</time></p>
      </header>
      {(receipt.cashbackCents ?? 0) > 0 && <p className="qr-receipt-points"><span>Original amount</span><strong>SGD {formatCentsToSgd(receipt.originalAmountCents ?? receipt.amountCents + (receipt.cashbackCents ?? 0))}</strong></p>}
      {receipt.cashbackPercent !== undefined && receipt.cashbackPercent > 0 && <p className="qr-receipt-points"><span>{receipt.membershipTier} cashback applied ({receipt.cashbackPercent}%)</span><strong>−SGD {formatCentsToSgd(receipt.cashbackCents ?? 0)}</strong></p>}
      <div className="qr-receipt-total"><span>Total paid</span><strong>SGD {formatCentsToSgd(receipt.amountCents)}</strong></div>
      <h3 className="qr-receipt-breakdown-title">Paid with</h3>
      <dl>{paymentParts.map(([label, cents]) => <div key={label}><dt>{label}</dt><dd>SGD {formatCentsToSgd(cents)}</dd></div>)}</dl>
      <p className="qr-receipt-points"><span>Hawker Points earned</span><strong>+{receipt.pointsEarned}</strong></p>
      <p className="qr-receipt-points"><span>Total Hawker Points</span><strong>{receipt.pointsBalanceBefore !== undefined && receipt.pointsBalanceAfter !== undefined ? `${receipt.pointsBalanceBefore} + ${receipt.pointsEarned} = ${receipt.pointsBalanceAfter}` : 'Unavailable'}</strong></p>
      <footer className="qr-receipt-footer">
        <p className="qr-receipt-id"><span>Receipt No.:</span><span>{receipt.transactionId}</span></p>
        <p className="qr-receipt-simulation">Simulated payment</p>
      </footer>
    </section>
  </div>
}
