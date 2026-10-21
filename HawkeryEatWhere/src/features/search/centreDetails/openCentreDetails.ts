// Which centre the shared Centre Details Screen is showing, plus the seam entry point.
// A module level store lets any screen open the details screen without passing callbacks
// through every band, and it gives Home's coming seam a real function to import.
import { useSyncExternalStore } from 'react'

let openCentreId: string | null = null
const listeners = new Set<() => void>()

function emitChange(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): string | null {
  return openCentreId
}

// The real implementation of Home's Centre Details seam. Home's provider imports this in
// place of its stub at merge, with no change to Home's calling code.
// The identifier is resolved where the discovery payload already lives, so opening the
// screen does not request the same centres a second time.
export function openCentreDetails(centreId: string): void {
  openCentreId = centreId
  emitChange()
}

// Close the details screen and return to the screen underneath.
export function closeCentreDetails(): void {
  openCentreId = null
  emitChange()
}

// Subscribe a host component to the open centre id.
export function useOpenCentreId(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
