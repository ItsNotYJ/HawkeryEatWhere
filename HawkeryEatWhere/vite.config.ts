import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin, type PluginOption } from 'vite'

// Serves the Centre Data Endpoint during local development.
// Vite does not serve the api/ folder, so without this the screen can only use the stub.
// It is registered only when VITE_USE_REAL_CENTRE_DATA is the string true, which means a
// developer asked for live data, and it reads data.gov.sg through the same adapter the
// deployed function uses. Results are held briefly so a page reload does not refetch.
function devCentreDataEndpoint(): Plugin {
  const CACHE_TTL_MS = 10 * 60 * 1000
  let cache: { at: number; status: number; body: unknown } | null = null

  return {
    name: 'dev-centre-data-endpoint',
    configureServer(server) {
      server.middlewares.use('/api/centre-data', (_request, response) => {
        void (async () => {
          const { buildCentreDataResponse } = await import('./api/centreDataPayload.ts')

          if (!cache || Date.now() - cache.at > CACHE_TTL_MS) {
            const result = await buildCentreDataResponse()
            cache = { at: Date.now(), status: result.status, body: result.body }
          }

          response.statusCode = cache.status
          response.setHeader('content-type', 'application/json')
          // A failed read is never cached, matching the deployed function.
          if (cache.status !== 200) cache = null
          response.end(JSON.stringify(cache?.body ?? null))
        })()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const plugins: PluginOption[] = [react(), tailwindcss()]

  if (env.VITE_USE_REAL_CENTRE_DATA === 'true') plugins.push(devCentreDataEndpoint())

  return { plugins }
})
