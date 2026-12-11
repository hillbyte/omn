import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'

const rawPort = process.env.PORT ?? '23598'
const port = Number(rawPort)

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
})
