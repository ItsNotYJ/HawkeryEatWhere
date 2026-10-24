import { defineSecret } from 'firebase-functions/params'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { isRouteRequest } from '../../src/lib/routing'
import { createOneMapRouter, RoutingError } from './oneMapRouting'

const email = defineSecret('ONEMAP_EMAIL')
const password = defineSecret('ONEMAP_PASSWORD')
const route = createOneMapRouter(() => ({ email: email.value(), password: password.value() }))

// Authenticated routing proxy. Credentials remain in Secret Manager, coordinates are never persisted or logged.
export const getOneMapRoute = onCall({ secrets: [email, password], timeoutSeconds: 45, maxInstances: 5 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to get directions.')
  if (!isRouteRequest(request.data)) throw new HttpsError('invalid-argument', 'Choose valid Singapore locations and a supported travel mode.')
  try { return await route(request.data) } catch (error) {
    const kind = error instanceof RoutingError ? error.kind : 'unavailable'
    throw new HttpsError(kind === 'rate_limited' ? 'resource-exhausted' : kind === 'no_route' ? 'not-found' : 'unavailable',
      kind === 'no_route' ? 'OneMap could not find a route for this journey. Try another travel mode.' : 'OneMap directions are temporarily unavailable. Please try again.')
  }
})
