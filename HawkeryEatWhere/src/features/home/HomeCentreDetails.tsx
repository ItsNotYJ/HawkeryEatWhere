import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { auth } from '../../lib/firebase'
import { todayIso } from '../../lib/dates'
import { addFavourite, removeFavourite } from '../favourites/favouriteService'
import CentreDetailsScreen from '../search/centreDetails/CentreDetailsScreen'
import DirectionsOverlay from '../search/DirectionsOverlay'
import ClosedCentreWarning from '../search/ClosedCentreWarning'
import { cachedDeviceLocation } from '../search/locationSession'
import type { HomeFavourite } from './homeFavouritesService'

export default function HomeCentreDetails({ item, onClose, onSavedChange }: { item: HomeFavourite; onClose: () => void; onSavedChange: (saved: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [saved, setSaved] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<'details' | 'warning' | 'directions'>('details')
  const [location, setLocation] = useState(cachedDeviceLocation)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const element = dialog.current
    element?.showModal()
    return () => { element?.close(); if (previous?.isConnected) previous.focus() }
  }, [])
  async function toggleSaved() {
    const user = auth?.currentUser
    if (!user || pending) return
    setPending(true); setError(null)
    try {
      await (saved ? removeFavourite : addFavourite)(user, item.id)
      if (auth?.currentUser?.uid !== user.uid) return
      setSaved(!saved); onSavedChange(!saved)
    } catch { setError('Your saved centre could not be updated. Please retry.') }
    finally { setPending(false) }
  }
  if (!item.centre || !item.source) return null
  return createPortal(<dialog ref={dialog} className="home-centre-dialog" aria-label="Centre details" onCancel={event => { event.preventDefault(); if (view !== 'details') setView('details'); else onClose() }}>
    {view === 'details' && <CentreDetailsScreen centre={item.centre} closure={item.closure} availability={item.availability} source={item.source} selectedDate={todayIso()} searchLocation={location}
      isFavourite={saved} favouritePending={pending} favouriteError={error} onBack={onClose} onToggleFavourite={() => void toggleSaved()}
      onDirections={() => setView(item.availability === 'closed' ? 'warning' : 'directions')} />}
    {view === 'warning' && <ClosedCentreWarning centre={item.centre} selectedDate={todayIso()} availabilityOf={() => 'unavailable'} onContinue={() => setView('directions')} onCancel={() => setView('details')} onSelectAlternative={() => {}} />}
    {view === 'directions' && <DirectionsOverlay destination={item.centre} deviceLocation={location} onDeviceLocation={setLocation} onClose={() => setView('details')} />}
  </dialog>, document.body)
}
