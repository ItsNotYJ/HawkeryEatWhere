import { buildCentreDataResponse } from '../server/centreDataPayload.ts'

// Vercel Node function at the /api/centre-data route.
// The data.gov.sg key is read only inside the adapter, on this server, and never logged.
// ponytail: the edge cache is a short shared TTL, with no per-centre invalidation and no
// background refresh. Ceiling, a cached payload can be up to the TTL old, which stays
// inside the 24 hour staleness bound the client already enforces. Upgrade path, add a
// scheduled revalidate or a per-dataset ETag if read volume grows.

// Keep the handler free of the Vercel runtime type package, so the project adds no
// dependency for two method calls.
type NodeResponse = {
  setHeader(name: string, value: string): void
  status(code: number): { json(body: unknown): void }
}

export default async function handler(
  _request: unknown,
  response: NodeResponse,
): Promise<void> {
  const { status, body } = await buildCentreDataResponse()

  // A failed read is never cached, so a retry reaches data.gov.sg again.
  response.setHeader(
    'Cache-Control',
    status === 200 ? 's-maxage=300, stale-while-revalidate=600' : 'no-store',
  )
  response.status(status).json(body)
}
