import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'

function fileProxyPlugin(): Plugin {
  return {
    name: 'file-proxy',
    configureServer(server) {
      server.middlewares.use('/file-proxy', (req: IncomingMessage, res: ServerResponse) => {
        if (req.method === 'OPTIONS') {
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS')
          res.setHeader('Access-Control-Allow-Headers', '*')
          res.statusCode = 204
          res.end()
          return
        }

        const targetUrl = new URLSearchParams(req.url?.slice(1) || '').get('url')
        if (!targetUrl) {
          res.statusCode = 400
          res.end('Missing url param')
          return
        }

        const chunks: Buffer[] = []
        req.on('data', (chunk: Buffer) => chunks.push(chunk))
        req.on('end', async () => {
          try {
            const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined
            const skipReqHeaders = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'origin', 'referer'])
            const forwardHeaders: Record<string, string> = {}
            for (const [k, v] of Object.entries(req.headers)) {
              if (!skipReqHeaders.has(k) && v) {
                forwardHeaders[k] = Array.isArray(v) ? v[0] : v
              }
            }

            const response = await fetch(targetUrl, {
              method: req.method,
              headers: forwardHeaders,
              body: body && body.length > 0 ? body : undefined,
            })

            res.statusCode = response.status
            const skipResHeaders = new Set(['transfer-encoding', 'content-encoding', 'content-length'])
            response.headers.forEach((v, k) => {
              if (!skipResHeaders.has(k)) res.setHeader(k, v)
            })
            res.setHeader('Access-Control-Allow-Origin', '*')

            const buffer = await response.arrayBuffer()
            res.end(Buffer.from(buffer))
          } catch (err) {
            res.statusCode = 502
            res.end(`Proxy error: ${err}`)
          }
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), fileProxyPlugin()],
  // Must be relative ('./') for this platform's BYOR build pipeline. The pipeline
  // rewrites relative asset paths in index.html during publish; absolute paths
  // (`/dataapps/<slug>/...`) are left alone and cause asset 404s in production.
  // This matches what works on the platform's known-good DataApp slots.
  base: './',
  server: {
    host: '0.0.0.0',
    hmr: false,
    allowedHosts: ['.rapidcanvas.ai', '.rapidcanvas.net', 'localhost'],
    proxy: {
      // Local dev proxies — all routed to the local FastAPI on :8000.
      // `/api` covers signed-URL shims (mimicked from RC platform).
      // `/local/...` covers actual data file reads/writes.
      // `/fastapi-local/...` covers the multi-user finalize endpoint (the
      //   prefix is stripped so the backend sees /api/v1/...).
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/local': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/fastapi-local': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/fastapi-local/, ''),
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    strictPort: false,
    allowedHosts: ['.rapidcanvas.ai', '.rapidcanvas.net'],
  },
  build: {
    sourcemap: true,
  }
})
