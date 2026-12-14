import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

const BOARD_SERVER = `http://127.0.0.1:${process.env.BOARD_PORT || 4790}`

export default defineConfig({
  plugins: [svelte()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    host: '127.0.0.1',
    port: 4791,
    strictPort: true,
    proxy: {
      '/events': {
        target: BOARD_SERVER,
        // The board server only answers to its own Host.
        changeOrigin: true,
        // The proxy keeps the page's stream open after the board server stops, so the page would never show it lost the server.
        configure: proxy => proxy.on('proxyRes', (serverStream, _request, pageStream) => serverStream.on('close', () => pageStream.destroy())),
      },
    },
  },
})
