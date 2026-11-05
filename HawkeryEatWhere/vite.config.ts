import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin, type PluginOption } from 'vite'

// Serves public discovery endpoints during local development.
// Vite does not serve the api/ folder, so without this the screen can only use the stub.
// The NEA endpoint is enabled only when VITE_USE_REAL_CENTRE_DATA is true. GoWhere is always enabled.
// The live NEA flag means a
// developer asked for live data, and it reads data.gov.sg through the same adapter the
// deployed function uses. Results are held briefly so a page reload does not refetch.
function devCentreDataEndpoint(liveCentres: boolean): Plugin {
  const CACHE_TTL_MS = 10 * 60 * 1000
  let cache: { at: number; status: number; body: unknown } | null = null

  return {
    name: 'dev-centre-data-endpoint',
    configureServer(server) {
      server.middlewares.use('/api/gowhere-data', (request, response) => {
        void import('./api/gowhere-data.ts').then(({ default: handler }) => handler(request, {
          setHeader: (name, value) => { response.setHeader(name, value) },
          status: (code) => ({ json: (body) => {
            response.statusCode = code
            response.setHeader('content-type', 'application/json')
            response.end(JSON.stringify(body))
          } }),
        }))
      })
      if (!liveCentres) return
      server.middlewares.use('/api/centre-data', (_request, response) => {
        void (async () => {
          const { buildCentreDataResponse } = await import('./server/centreDataPayload.ts')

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

  plugins.push(devCentreDataEndpoint(env.VITE_USE_REAL_CENTRE_DATA === 'true'))

  return { plugins }
})
