import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { auth } from '../../lib/firebase'
import { readPersistedReceipt } from '../qrpayment/transactionService'
import PaymentReceipt from '../qrpayment/PaymentReceipt'
import type { DigitalReceipt } from '../qrpayment/models'
import type { PointsEntry, WalletVoucher } from './rewardsData'
import '../qrpayment/qrpayment.css'

const date = (at: number) => new Date(at).toLocaleString('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function PointsHistory({ history, vouchers }: { history: PointsEntry[]; vouchers: WalletVoucher[] }) {
  const [allHistory, setAllHistory] = useState(false)
  const [selected, setSelected] = useState<PointsEntry | null>(null)
  return <>
    <h3 className="rewards-subhead">Points history</h3>
    {!history.length ? <p className="rewards-empty">No points activity yet.</p> : <ul className="history-list">
      {(allHistory ? history : history.slice(0, 5)).map(entry => <li key={entry.id}>
        <button className="history-row history-activity" type="button" onClick={() => setSelected(entry)}>
          <span className="history-reason">{entry.reason}</span><time className="history-date" dateTime={new Date(entry.at).toISOString()}>{date(entry.at)}</time>
          <span className={`history-delta${entry.delta < 0 ? ' is-spent' : ' is-earned'}`}>{entry.delta < 0 ? '' : '+'}{entry.delta.toLocaleString('en-SG')} pts <span aria-hidden="true">›</span></span>
        </button>
      </li>)}
    </ul>}
    {history.length > 5 && <button className="rewards-retry" type="button" onClick={() => setAllHistory(value => !value)}>{allHistory ? 'Show recent history' : 'View all history'}</button>}
    {selected && <ActivityDetails key={selected.id} entry={selected} voucher={vouchers.find(voucher => voucher.voucherId === selected.source?.id)} onClose={() => setSelected(null)} />}
  </>
}

function ActivityDetails({ entry, voucher, onClose }: { entry: PointsEntry; voucher?: WalletVoucher; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [receipt, setReceipt] = useState<DigitalReceipt | null>(null)
  const [loading, setLoading] = useState(entry.source?.kind === 'purchase')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const element = dialog.current
    element?.showModal()
    return () => { element?.close(); previous?.focus() }
  }, [])
  useEffect(() => {
    if (entry.source?.kind !== 'purchase') return
    let active = true
    const uid = auth?.currentUser?.uid ?? ''
    void readPersistedReceipt(uid, entry.source.id).then(value => {
      if (!active || auth?.currentUser?.uid !== uid) return
      setReceipt(value)
      if (!value) setError('The receipt for this activity is unavailable.')
    }).catch(() => { if (active) setError('The receipt could not be loaded. Please retry.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [entry.source?.kind, entry.source?.id, attempt])

  return createPortal(<dialog ref={dialog} className="rewards-sheet points-activity-dialog" aria-labelledby="points-activity-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <button className="rewards-sheet-close" type="button" aria-label="Back to Points" onClick={onClose}>×</button>
    <h2 id="points-activity-title" className={entry.source?.kind === 'purchase' ? 'visually-hidden' : undefined}>{entry.reason}</h2>
    {entry.source?.kind !== 'purchase' && <dl className="rewards-sheet-meta">
      <div><dt>Points</dt><dd>{entry.delta >= 0 ? '+' : ''}{entry.delta.toLocaleString('en-SG')}</dd></div>
      <div><dt>Date, Singapore time</dt><dd>{date(entry.at)}</dd></div>
      {entry.balanceAfter !== undefined && <div><dt>Balance after activity</dt><dd>{entry.balanceAfter.toLocaleString('en-SG')} pts</dd></div>}
    </dl>}
    {loading && <p role="status">Loading purchase receipt…</p>}
    {error && <div role="status"><p>{error}</p><button className="rewards-retry" type="button" onClick={() => { setLoading(true); setError(''); setAttempt(value => value + 1) }}>Retry receipt</button></div>}
    {receipt && <PaymentReceipt receipt={receipt} onHome={onClose} returnLabel="Return to Points" embedded />}
    {entry.source?.kind === 'voucher' && (voucher ? <section aria-label="Redeemed voucher details">
      <dl className="rewards-sheet-meta">
        {voucher.faceValueCents !== undefined && <div><dt>Voucher value</dt><dd>SGD {(voucher.faceValueCents / 100).toFixed(2)}</dd></div>}
        <div><dt>Points redeemed</dt><dd>{voucher.costPoints.toLocaleString('en-SG')}</dd></div>
        <div><dt>Status</dt><dd>{voucher.status}</dd></div>
        <div><dt>Expiry</dt><dd>{date(voucher.expiresAt)}</dd></div>
      </dl>
    </section> : <p role="status">The voucher for this activity is unavailable.</p>)}
    {!entry.source && <p>Additional source details were not recorded for this activity.</p>}
  </dialog>, document.body)
}
