import { useEffect, useRef } from 'react'

const paymentMethods = ['Debit / Credit Card', 'Google Pay', 'Apple Pay', 'PayNow'] as const
export type PaymentMethod = typeof paymentMethods[number]

export function PaymentMethodIcon({ method }: { method: PaymentMethod }) {
  if (method === 'Debit / Credit Card') return <svg className="qr-payment-icon" viewBox="0 0 48 32" aria-hidden="true"><rect x="1" y="1" width="46" height="30" rx="5" fill="#FFFDF8" stroke="currentColor" strokeWidth="2" /><path d="M2 10h44" stroke="currentColor" strokeWidth="5" /><circle cx="30" cy="23" r="5" fill="#B93B2D" /><circle cx="37" cy="23" r="5" fill="#E9A33B" /></svg>
  if (method === 'PayNow') return <svg className="qr-payment-icon" viewBox="0 0 64 32" aria-hidden="true"><text x="1" y="14" fontSize="14" fontWeight="800" fill="#742065">Pay</text><text x="21" y="28" fontSize="14" fontWeight="800" fill="#742065">Now</text><path d="m44 5 8 0-3-3m3 3-3 3M17 26H9l3 3m-3-3 3-3" fill="none" stroke="#742065" strokeWidth="2" /></svg>
  if (method === 'Google Pay') return <svg className="qr-payment-icon" viewBox="0 0 64 32" aria-hidden="true"><path d="M23 16H13" stroke="#4285F4" strokeWidth="5" /><path d="M22 16a10 10 0 0 1-17 7" fill="none" stroke="#34A853" strokeWidth="5" /><path d="M5 23a10 10 0 0 1 0-14" fill="none" stroke="#FBBC05" strokeWidth="5" /><path d="M5 9a10 10 0 0 1 16 0" fill="none" stroke="#EA4335" strokeWidth="5" /><text x="28" y="22" fontSize="18" fill="currentColor">Pay</text></svg>
  return <svg className="qr-payment-icon" viewBox="0 0 64 32" aria-hidden="true"><path d="M18 8c2-1 3-4 3-6-3 0-5 2-6 5l3 1Zm8 15c-1 3-3 7-6 7-2 0-3-1-5-1s-3 1-5 1C5 29 1 19 4 13c2-4 5-5 8-4l4 1c3-2 7-2 10 2-5 3-5 9 0 11Z" fill="currentColor" /><text x="29" y="23" fontSize="18" fill="currentColor">Pay</text></svg>
}

export default function PaymentMethodSheet({ open, selected, onSelect, onClose }: { open: boolean; selected: PaymentMethod | null; onSelect: (method: PaymentMethod) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    else if (!open && dialog.current?.open) dialog.current.close()
  }, [open])
  return <dialog ref={dialog} className="qr-method-sheet" aria-labelledby="payment-method-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="qr-method-sheet-content">
      <header><h3 id="payment-method-title">Payment method</h3><button type="button" aria-label="Close payment methods" onClick={onClose}>×</button></header>
      <p>Choose how to pay the remaining amount.</p>
      <div className="qr-method-choices">{paymentMethods.map(method => <button type="button" key={method} aria-label={method} aria-pressed={selected === method} onClick={() => onSelect(method)}><PaymentMethodIcon method={method} /><span>{method}</span><span aria-hidden="true">{selected === method ? '✓' : '›'}</span></button>)}</div>
    </div>
  </dialog>
}
