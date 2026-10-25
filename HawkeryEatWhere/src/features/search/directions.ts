import { getFunctions, httpsCallable } from 'firebase/functions'
import { auth, firebaseApp } from '../../lib/firebase'
import { isRouteRequest, type DirectionsRoute, type RouteRequest } from '../../lib/routing'

// Request an authenticated OneMap route. Failures expose useful messages, never server credentials.
export async function getDirections(request: RouteRequest): Promise<DirectionsRoute> {
  if (!isRouteRequest(request)) throw new Error('Choose valid starting and destination locations in Singapore.')
  if (!firebaseApp || !auth?.currentUser) throw new Error('Sign in to get directions.')
  try {
    return (await httpsCallable<RouteRequest, DirectionsRoute>(getFunctions(firebaseApp), 'getOneMapRoute', { timeout: 45000 })(request)).data
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code === 'functions/not-found') throw new Error('No route is available for this journey. Try another travel mode or try again later.')
    if (code === 'functions/unauthenticated') throw new Error('Your session expired. Sign in again to get directions.')
    if (code === 'functions/resource-exhausted') throw new Error('OneMap is busy. Please wait a moment before trying again.')
    throw new Error('OneMap directions are unavailable. Please try again shortly.')
  }
}
