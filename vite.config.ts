import { defineConfig, type Connect } from 'vite'
import react from '@vitejs/plugin-react'

// Serve the same manifest and Apple touch icon on deep links as at app launch.
const appEntry: Connect.NextHandleFunction = (req, res, next) => {
  if (req.url && /^\/essentials\/?(?:\?|$)/.test(req.url)) {
    res.writeHead(307, { Location: req.url.replace(/^[^?]+/, '/essential') })
    res.end()
    return
  }
  if (req.url && /^\/essential\/?(?:\?|$)/.test(req.url)) {
    req.url = req.url.replace(/^[^?]+/, '/apps/essential/index.html')
  }
  const key = req.url?.match(/^\/apps\/(life|marketplace)(?:[/?]|$)/)?.[1]
  if (key && req.headers.accept?.includes('text/html')) req.url = '/apps/' + key + '/index.html'
  next()
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'dashboard-apps',
      configureServer(server) {
        server.middlewares.use(appEntry)
      },
      configurePreviewServer(server) {
        server.middlewares.use(appEntry)
      },
    },
  ],
  build: { rollupOptions: { input: ['index.html', 'apps/life/index.html', 'apps/marketplace/index.html', 'apps/essential/index.html'] } },
})
