import { useEffect, useRef } from 'react'
import type { WalletVoucher } from '../rewards/rewardsData'
import { formatCentsToSgd } from './money'

export default function VoucherSheet({ open, vouchers, selectedId, onSelect, onClose }: { open: boolean; vouchers: WalletVoucher[]; selectedId: string; onSelect: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  return <dialog ref={dialog} className="qr-method-sheet" aria-labelledby="voucher-selection-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="qr-method-sheet-content">
      <header><h3 id="voucher-selection-title">HawkeryEatWhere General Voucher</h3><button type="button" aria-label="Close vouchers" onClick={onClose}>×</button></header>
      <p>Choose one voucher. Unused value is forfeited.</p>
      <div className="qr-method-choices">
        <button type="button" aria-pressed={!selectedId} onClick={() => onSelect('')}><span>Do not use a voucher</span><span aria-hidden="true">{!selectedId ? '✓' : '›'}</span></button>
        {vouchers.map(voucher => <button key={voucher.voucherId} type="button" aria-pressed={selectedId === voucher.voucherId} onClick={() => onSelect(voucher.voucherId)}><span>{voucher.title}<small>SGD {formatCentsToSgd(voucher.faceValueCents ?? 0)}</small></span><span aria-hidden="true">{selectedId === voucher.voucherId ? '✓' : '›'}</span></button>)}
      </div>
    </div>
  </dialog>
}
