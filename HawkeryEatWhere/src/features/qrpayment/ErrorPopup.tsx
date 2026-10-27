import { useEffect, useId, useRef } from 'react'

export default function ErrorPopup({ message, onDismiss, title = 'Something went wrong' }: { message: string; onDismiss: () => void; title?: string }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (message && element && !element.open) element.showModal()
    else if (!message && element?.open) element.close()
  }, [message])
  return <dialog ref={dialog} className="qr-error-popup" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onCancel={onDismiss} onClose={onDismiss}>
    <span className="qr-error-icon" aria-hidden="true">!</span>
    <h2 id={`${id}-title`}>{title}</h2>
    <p id={`${id}-description`}>{message}</p>
    <button type="button" autoFocus onClick={() => { dialog.current?.close(); onDismiss() }}>OK</button>
  </dialog>
}
