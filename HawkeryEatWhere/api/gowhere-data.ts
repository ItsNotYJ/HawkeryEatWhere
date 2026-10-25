import { getGoWhere, GOWHERE_PAGE_SIZE } from '../server/goWhere.ts'

type Response = {
  setHeader(name: string, value: string): void
  status(code: number): { json(body: unknown): void }
}

// Public listings only. Pagination keeps each response below the hosting payload limit.
export default async function handler(request: { url?: string }, response: Response): Promise<void> {
  const value = new URL(request.url ?? '/', 'http://localhost').searchParams.get('page') ?? '0'
  response.setHeader('Cache-Control', 'no-store')
  if (!/^\d{1,4}$/.test(value)) {
    response.status(400).json({ error: 'Invalid page' })
    return
  }
  try {
    const data = await getGoWhere()
    const pages = Math.ceil(data.records.length / GOWHERE_PAGE_SIZE)
    const page = Number(value)
    if (page >= pages) {
      response.status(400).json({ error: 'Invalid page' })
      return
    }
    // Use the remaining lifetime so warm server data cannot gain another 24 hours in the CDN.
    const age = Date.now() - Date.parse(data.sources[0].fetchedAt)
    const remaining = Math.max(0, Math.floor((86400000 - age) / 1000))
    response.setHeader('Cache-Control', `max-age=0, s-maxage=${remaining}, must-revalidate`)
    response.status(200).json({ records: data.records.slice(page * GOWHERE_PAGE_SIZE, (page + 1) * GOWHERE_PAGE_SIZE), sources: data.sources, page, pages })
  } catch {
    response.status(503).json({ error: 'GoWhere listings are unavailable. Try again.' })
  }
}
