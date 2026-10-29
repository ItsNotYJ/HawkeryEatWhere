import { useEffect, useRef, useState } from 'react'
import { DecodeHintType } from '@zxing/library'
import { decodeVoucherQr } from '../rewards/voucherQrPayload'
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser'
import { decodeMerchantPayload, resolveMerchant } from './merchant'
import { decodeCdcQr } from './cdcQrPayload'
import ErrorPopup from './ErrorPopup'
import { merchantSeed, type Merchant } from './merchantSeed'

export default function MerchantScanner({ onMerchant, onCdcQr, onVoucherQr, onCameraUnavailable, fullScreen = false }: { fullScreen?: boolean; onCameraUnavailable?: () => void } & ({ onMerchant: (merchant: Merchant) => void; onCdcQr?: never; onVoucherQr?: never } | { onMerchant?: never; onCdcQr: (token: string) => void; onVoucherQr?: never } | { onMerchant?: never; onCdcQr?: never; onVoucherQr: (token: string) => void })) {
  const cameraUnavailable = useRef(onCameraUnavailable)
  useEffect(() => { cameraUnavailable.current = onCameraUnavailable }, [onCameraUnavailable])
  const video = useRef<HTMLVideoElement>(null)
  const controls = useRef<IScannerControls | null>(null)
  const torchTrack = useRef<MediaStreamTrack | null>(null)
  const torchChanging = useRef(false)
  const [torchAvailable, setTorchAvailable] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [torchBusy, setTorchBusy] = useState(false)
  const [active, setActive] = useState(fullScreen)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  const [message, setMessage] = useState('Use the camera or enter a merchant identifier.')
  const voucherMode = Boolean(onVoucherQr)
  const cdcMode = Boolean(onCdcQr)
  const customerMode = cdcMode || voucherMode
  const onVoucherQrRef = useRef(onVoucherQr)
  useEffect(() => { onVoucherQrRef.current = onVoucherQr }, [onVoucherQr])
  const onCdcQrRef = useRef(onCdcQr)
  useEffect(() => { onCdcQrRef.current = onCdcQr }, [onCdcQr])
  const onMerchantRef = useRef(onMerchant)
  useEffect(() => { onMerchantRef.current = onMerchant }, [onMerchant])

  async function toggleTorch() {
    const track = torchTrack.current
    if (!track || !torchAvailable || torchChanging.current) return
    torchChanging.current = true
    setTorchBusy(true)
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] })
      if (torchTrack.current === track) setTorchOn(!torchOn)
    } catch {
      if (torchTrack.current === track) {
        setTorchAvailable(false)
        setError('The torch is unavailable on this camera. You can continue scanning without it.')
      }
    } finally {
      torchChanging.current = false
      setTorchBusy(false)
    }
  }

  function decoded(raw: string): (() => void) | null {
    if (onVoucherQrRef.current) {
      const token = decodeVoucherQr(raw)
      return token ? () => onVoucherQrRef.current?.(token) : null
    }
    if (onCdcQrRef.current) {
      const token = decodeCdcQr(raw)
      return token ? () => onCdcQrRef.current?.(token) : null
    }
    const merchant = resolveMerchant(decodeMerchantPayload(raw))
    return merchant ? () => onMerchantRef.current?.(merchant) : null
  }
  function resolve(raw: string) {
    const accept = decoded(raw)
    if (!accept) { setError('QR code is not recognised. Try again.'); return }
    controls.current?.stop()
    setActive(false)
    accept()
  }
  useEffect(() => {
    if (!active || !video.current) return
    let disposed = false
    let ready = false
    const timeout = window.setTimeout(() => {
      if (!ready) { disposed = true; stop(); setActive(false); if (fullScreen && cameraUnavailable.current) cameraUnavailable.current(); else setError('Camera timed out. Enter a merchant identifier below.') }
    }, 20_000)
    const reader = new BrowserQRCodeReader(new Map([[DecodeHintType.TRY_HARDER, true]]), { delayBetweenScanAttempts: 100, delayBetweenScanSuccess: 100 })
    let stream: MediaStream | null = null
    let ownedControls: IScannerControls | null = null
    let rejectedPayload = ''
    const stop = () => {
      ownedControls?.stop()
      stream?.getTracks().forEach(track => track.stop())
      if (torchTrack.current && stream?.getTracks().includes(torchTrack.current)) {
        torchTrack.current = null
        setTorchAvailable(false)
        setTorchOn(false)
      }
      if (video.current?.srcObject === stream && video.current) video.current.srcObject = null
    }
    async function start() {
      try {
        if (window.isSecureContext === false) throw new Error('insecure_context')
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera_unsupported')
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })
        if (disposed) { stop(); return }
        const track = stream.getVideoTracks?.()[0]
        try {
          const capabilities = track?.getCapabilities?.() as MediaTrackCapabilities & { focusMode?: string[] }
          if (capabilities?.focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
        } catch { /* Optional focus controls must not prevent scanning. */ }
        if (disposed) { stop(); return }
        const element = video.current
        if (!element) { stop(); return }
        const scanner = await reader.decodeFromStream(stream, element, (result, _error, currentScanner) => {
          if (disposed) { currentScanner.stop(); return }
          if (result) {
            const accept = decoded(result.getText())
            if (accept) { disposed = true; stop(); currentScanner.stop(); setActive(false); accept() }
            else if (rejectedPayload !== result.getText()) { rejectedPayload = result.getText(); setError('QR code is not recognised. Try the correct HawkeryEatWhere QR code.') }
          }
        })
        if (disposed) { scanner.stop(); stop(); return }
        ownedControls = scanner
        controls.current = scanner
        ready = true
        window.clearTimeout(timeout)
        setMessage('')
        let capability: boolean | boolean[] | undefined
        try { capability = (track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean | boolean[] }) | undefined)?.torch } catch { capability = false }
        if (track && (capability === true || (Array.isArray(capability) && capability.includes(true) && capability.includes(false)))) {
          torchTrack.current = track
          setTorchAvailable(true)
        }
      } catch (reason) {
        stop()
        window.clearTimeout(timeout)
        if (disposed) return
        setActive(false)
        if (fullScreen && cameraUnavailable.current) { disposed = true; cameraUnavailable.current(); return }
        const name = reason instanceof Error ? reason.name : ''
        const detail = reason instanceof Error ? reason.message : ''
        setError(detail === 'insecure_context' ? 'Camera access requires HTTPS or localhost. A phone cannot use the camera on an HTTP network address.'
          : detail === 'camera_unsupported' ? 'This browser does not provide camera access. Open the app in Safari or Chrome, or enter a merchant identifier.'
          : name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'Camera permission was denied. Allow camera access in the browser site settings, then tap Start camera.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError' ? 'No camera was found. Connect a camera or enter a merchant identifier.'
          : name === 'NotReadableError' || name === 'TrackStartError' ? 'The camera is busy or unavailable. Close other apps using it, then tap Start camera.'
          : 'Camera could not start. Tap Start camera to retry, or enter a merchant identifier.')
      }
    }
    void start()
    return () => { disposed = true; window.clearTimeout(timeout); stop(); if (controls.current === ownedControls) controls.current = null }
  }, [active, fullScreen])
  return <section className={`qr-scanner${fullScreen ? ' qr-scanner-fullscreen' : ''}`}>
    <ErrorPopup message={error} onDismiss={() => setError('')} />
    <h2>{voucherMode ? 'Scan supermarket voucher QR' : cdcMode ? 'Scan customer CDC QR' : 'Scan merchant QR'}</h2>
    <p className="qr-subtitle">{voucherMode ? 'Scan a customer supermarket reward voucher.' : cdcMode ? 'Scan a customer code for a simulated CDC redemption.' : 'Point your camera at a merchant code.'}</p>
    {message && <p role="status">{customerMode ? 'Use the camera or paste a customer QR payload below.' : message}</p>}
    <div className={`qr-camera${active ? ' is-active' : ''}`}>
      {active ? <video ref={video} autoPlay muted playsInline aria-label={customerMode ? 'Customer CDC QR camera preview' : 'Merchant QR camera preview'} /> : <div className="qr-camera-placeholder"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM19 15h2v6h-6v-2" /></svg><span>Ready when you are</span></div>}
      <div className="qr-camera-frame" aria-hidden="true"><i /><i /><i /><i /></div>
      <span className="qr-camera-caption">{active ? 'Keep the whole QR and its white border visible. Hold steady and move back if blurry.' : 'Start camera to scan'}</span>
    </div>
    <button className="qr-torch" type="button" aria-label={torchOn ? 'Turn torch off' : 'Turn torch on'} aria-pressed={torchOn} title={torchAvailable ? 'Camera torch' : 'Torch unavailable on this camera'} disabled={!active || !torchAvailable || torchBusy} onClick={() => void toggleTorch()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8v5l-2 4v10h-4V11L8 7zM8 7h8M11 14h2" /></svg></button>
    {!fullScreen && <button className={active ? 'qr-camera-stop' : 'qr-camera-retry'} type="button" onClick={() => { setError(''); setActive(!active) }}>{active ? 'Stop camera' : 'Start camera'}</button>}
    <form hidden={fullScreen} className="qr-manual-form" onSubmit={event => { event.preventDefault(); resolve(customerMode || manual.startsWith('HEW-MERCHANT:') ? manual : `HEW-MERCHANT:${manual}`) }}>
      <label htmlFor="merchant-id">{customerMode ? 'Customer QR payload' : 'Merchant identifier or QR payload'}</label>
      <input id="merchant-id" value={manual} onChange={event => setManual(event.target.value)} autoComplete="off" />
      <button type="submit">{voucherMode ? 'Read voucher QR' : cdcMode ? 'Read CDC QR' : 'Find merchant'}</button>
    </form>
    <details hidden={customerMode || fullScreen}><summary>Merchant identifiers</summary><ul>{merchantSeed.map(merchant => <li key={merchant.id}>{merchant.id}, {merchant.name}</li>)}</ul></details>
  </section>
}
