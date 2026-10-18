import SimulatedValue from '../../components/SimulatedValue'
import type { DigitalReceipt } from './models'

export default function PaymentReceipt({ receipt, onHome }: { receipt: DigitalReceipt; onHome: () => void }) {
  return <div className="qrpayment-screen qr-completion-screen">
    <header className="qr-checkout-header"><button type="button" className="qr-checkout-back" aria-label="Return to Home" onClick={onHome}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button><h1>Payment complete</h1></header>
    <section className="qr-receipt qr-completion-receipt" aria-label="Digital receipt">
      <span className="qr-receipt-check" aria-hidden="true">✓</span>
      <h2>{receipt.merchantName}</h2><p>Stall {receipt.stallNumber} · {receipt.centreId}</p>
      <p className="qr-receipt-date">{new Date(receipt.at).toLocaleString()}</p>
      <div className="qr-receipt-total"><span>Total paid, SGD</span><SimulatedValue label="" cents={receipt.amountCents} /></div>
      <dl>{Object.entries({ 'CDC vouchers': receipt.cdcAppliedCents, 'Other payment': receipt.allocation.otherCents, ...(receipt.allocation.cashCents > 0 ? { Cash: receipt.allocation.cashCents } : {}), ...(receipt.voucherAppliedCents > 0 ? { Voucher: receipt.voucherAppliedCents } : {}) }).map(([label, cents]) => <div key={label}><dt>{label}</dt><dd>SGD <SimulatedValue label="" cents={cents} /></dd></div>)}</dl>
      <p className="qr-points">✦ +{receipt.pointsEarned} Hawker Points</p>
      <p className="qr-receipt-id">Receipt {receipt.transactionId}</p>
    </section>
  </div>
}
