import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { applySeo } from './server/html.js'

const API = 'http://localhost:4000'
// Forward the browser's host so sitemap/robots/SEO links point at the dev site.
const toApi = { target: API, xfwd: true }

// In development, ask the API for each page's SEO tags so the dev server
// serves the same <head> as production (server/index.js does this there).
function devSeo() {
  return {
    name: 'dev-seo',
    apply: 'serve',
    async transformIndexHtml(html, ctx) {
      const host = ctx.server?.config.server.port ? `localhost:${ctx.server.config.server.port}` : 'localhost:5173'
      try {
        const res = await fetch(`${API}/__seo?path=${encodeURIComponent(ctx.originalUrl || '/')}`, { signal: AbortSignal.timeout(1500), headers: { 'x-forwarded-host': host } })
        return res.ok ? applySeo(html, await res.json()) : html
      } catch {
        return html
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), devSeo()],
  server: {
    // The Express API (server/index.js) runs on :4000 during development.
    proxy: {
      '/api': API,
      '/uploads': API,
      '/sitemap.xml': toApi,
      '/robots.txt': toApi,
      '/__seo': toApi,
    },
  },
})
