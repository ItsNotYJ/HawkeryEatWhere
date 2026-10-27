import { useEffect, useRef, useState } from 'react'
import { linkHouseholdWallet } from './cdcWalletService'
import SimulatedValue from '../../components/SimulatedValue'
import type { CdcWallet } from './models'

type Props = {
  returnToWallet?: boolean
  onLinked: (wallet: CdcWallet) => void
  onDone: () => void
  onCancel: () => void
}

/** Guides consent and simulated linking, reports success only after the wallet service succeeds. */
export default function LinkCdcWallet({ onLinked, onDone, onCancel, returnToWallet = false }: Props) {
  const [step, setStep] = useState<'prompt' | 'opening' | 'consent' | 'linking' | 'success'>('prompt')
  const [error, setError] = useState('')
  const [linkedWallet, setLinkedWallet] = useState<CdcWallet | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [step])
  useEffect(() => {
    if (step !== 'opening' && step !== 'success') return
    const timer = window.setTimeout(() => {
      if (step === 'opening') setStep('consent')
      else onDone()
    }, step === 'opening' ? 900 : 6000)
    return () => window.clearTimeout(timer)
  }, [step, onDone])

  useEffect(() => {
    if (step !== 'linking') return
    let active = true
    let timer: number
    const delay = new Promise<void>(resolve => { timer = window.setTimeout(resolve, 2200) })
    void (async () => {
      try {
        const [result] = await Promise.all([linkHouseholdWallet(), delay])
        if (!active) return
        if (!result.ok) throw new Error('link_failed')
        setLinkedWallet(result.result)
        onLinked(result.result)
        setStep('success')
      } catch {
        if (!active) return
        setError('Your wallet could not be linked. Please try again.')
        setStep('consent')
      }
    })()
    return () => { active = false; window.clearTimeout(timer) }
  }, [step, onLinked])

  const busy = step === 'opening' || step === 'linking'
  return <section className="qrpayment-screen qr-link-screen" aria-busy={busy} aria-labelledby="cdc-link-heading">
    <div className="qr-link-content">
      <span className={`qr-link-symbol${step === 'success' ? ' is-success' : ''}`} aria-hidden="true">{step === 'success' ? '✓' : <svg viewBox="0 0 24 24"><path d="M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7M20 11h-6v6h6M16 14h1" /></svg>}</span>
      <p className="qr-link-demo">Simulated CDC wallet</p>
      <h1 id="cdc-link-heading" ref={heading} tabIndex={-1}>{step === 'prompt' ? 'Pay more easily with CDC' : step === 'opening' ? 'Opening wallet connection' : step === 'consent' ? 'Link CDC Wallet to HawkeryEatWhere Singapore' : step === 'linking' ? 'Linking your CDC wallet' : 'Congratulations! Your CDC wallet is linked'}</h1>
      {step === 'prompt' && <>
        <p>Link your CDC wallet to view General CDC Vouchers and Supermarket CDC Vouchers, and use eligible vouchers when you pay.</p>
        <p className="qr-link-note">This demo uses simulated vouchers. No official CDC account is connected and no real money moves.</p>
        <button type="button" onClick={() => setStep('opening')}>Link CDC Wallet</button>
        <button className="qr-link-secondary" type="button" onClick={onCancel}>Not now</button>
      </>}
      {busy && <div className="qr-link-loading" role="status"><span className="qr-link-spinner" aria-hidden="true" /><p>{step === 'opening' ? 'Preparing your simulated wallet permissions…' : 'Connecting your simulated wallet. Please wait…'}</p></div>}
      {step === 'consent' && <>
        <p>Allow HawkeryEatWhere Singapore to use your simulated CDC wallet with this signed in account.</p>
        <fieldset className="qr-link-permissions"><legend>Required permissions</legend>
          <label><input type="checkbox" checked disabled />View simulated voucher balances and expiry dates.</label>
          <label><input type="checkbox" checked disabled />Apply eligible simulated vouchers after you confirm each payment.</label>
          <label><input type="checkbox" checked disabled />View simulated CDC credits, deductions and receipts.</label>
        </fieldset>
        <p className="qr-link-note">All permissions are required to link. You may cancel the link anytime. (Simulated CDC link flow)</p>
        {error && <p role="alert" className="qr-link-error">{error}</p>}
        <button type="button" onClick={() => { setError(''); setStep('linking') }}>Confirm and link</button>
        <button className="qr-link-secondary" type="button" onClick={onCancel}>Cancel</button>
      </>}
      {step === 'success' && <>
        <div className="qr-link-confetti" aria-hidden="true">{Array.from({ length: 16 }, (_, index) => <i key={index} style={{ left: `${(index * 7) % 100}%`, animationDelay: `${(index % 5) * 90}ms`, rotate: `${index * 31}deg` }} />)}</div>
        <p>You’re ready to start paying with your simulated CDC vouchers.</p>
        {linkedWallet && <dl className="qr-link-balances">
          <div><dt>General CDC Vouchers</dt><dd>SGD <SimulatedValue label="" cents={linkedWallet.generalCents} /></dd></div>
          <div><dt>Supermarket CDC Vouchers</dt><dd>SGD <SimulatedValue label="" cents={linkedWallet.supermarketCents} /></dd></div>
        </dl>}
        <p className="qr-link-note" role="status">{returnToWallet ? 'Returning to your wallet…' : 'Returning to the scanner…'}</p>
        <button type="button" onClick={onDone}>{returnToWallet ? 'Return to Wallet' : 'Start scanning'}</button>
      </>}
    </div>
  </section>
}
