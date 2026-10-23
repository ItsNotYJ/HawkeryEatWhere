import { useEffect, useState } from 'react'
import ErrorPopup from './ErrorPopup'
import QRCode from 'qrcode'
import SimulatedValue from '../../components/SimulatedValue'
import { cdcDisplayPayload } from './cdcDisplay'
import type { CdcWallet } from './models'

export default function GenerateCdcQr({ wallet }: { wallet: CdcWallet | null }) {
  const [error, setError] = useState('')
  const [input, setInput] = useState('')
  const [image, setImage] = useState({ payload: '', url: '', error: '' })
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer) }, [])
  const balance = wallet ? (wallet.generalExpiry > now ? wallet.generalCents : 0) + (wallet.supermarketExpiry > now ? wallet.supermarketCents : 0) : 0
  const result = cdcDisplayPayload(input, balance)
  const payload = wallet && 'payload' in result ? result.payload : ''
  useEffect(() => {
    let current = true
    if (payload) QRCode.toDataURL(payload).then(url => { if (current) setImage({ payload, url, error: '' }) }).catch(() => { if (current) setError('QR could not be generated. Change the amount to retry.') })
    return () => { current = false }
  }, [payload])
  return <section className="qr-generate">
    <ErrorPopup message={error} onDismiss={() => setError('')} />
    <h2>Generate CDC QR</h2>
    <p>Display only. No balance deduction, purchase, points or voucher changes.</p>
    <p>Available CDC, SGD <SimulatedValue label="" cents={balance} /></p>
    {!wallet && <p>Link a household wallet first.</p>}
    <label htmlFor="qr-display-amount">Proposed CDC amount, SGD</label>
    <input disabled={!wallet} id="qr-display-amount" inputMode="decimal" value={input} onChange={event => setInput(event.target.value)} onBlur={() => { if (input && 'error' in result) setError(result.error) }} />
    {payload && <p>Proposed amount, SGD <SimulatedValue label="" cents={'cents' in result ? result.cents : 0} /></p>}
    {payload && image.payload === payload && image.url && <img src={image.url} width="240" height="240" alt="CDC amount QR, display only" />}
  </section>
}
