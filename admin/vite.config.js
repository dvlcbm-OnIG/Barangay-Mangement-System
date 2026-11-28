import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  base: '/',
  server: { port: 5174, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        dashboard: resolve(rootDir, 'index.html'),
        login: resolve(rootDir, 'login.html'),
        accounts: resolve(rootDir, 'accounts.html'),
        residents: resolve(rootDir, 'showResidents.html'),
        requests: resolve(rootDir, 'documentRequests.html'),
        complaints: resolve(rootDir, 'complaints.html'),
        assistance: resolve(rootDir, 'assistance.html'),
        officials: resolve(rootDir, 'officials.html'),
        announcements: resolve(rootDir, 'announcements.html'),
        appointments: resolve(rootDir, 'appointments.html'),
      },
    },
  },
})
