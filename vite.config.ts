import { defineConfig, type Connect } from 'vite'
import react from '@vitejs/plugin-react'

// Serve the same manifest and Apple touch icon on deep links as at app launch.
const appEntry: Connect.NextHandleFunction = (req, _res, next) => {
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
