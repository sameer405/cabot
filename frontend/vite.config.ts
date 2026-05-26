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
  // The slug below is rewritten by deploy-frontend.sh on every deploy.
  // Local dev (`yarn dev`) falls back to BASE_PATH env or this last-deployed slug.
  base: process.env.BASE_PATH ?? '/dataapps/3ab82a96-dd4c-4d7e-b11e-d2c43da784fe',
  server: {
    host: '0.0.0.0',
    hmr: false,
    allowedHosts: ['.rapidcanvas.ai', '.rapidcanvas.net', 'localhost'],
    proxy: {
      '/api': {
        target: 'https://app.rapidcanvas.ai',
        changeOrigin: true,
        headers: {
          Origin: 'https://app.rapidcanvas.ai',
        },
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
