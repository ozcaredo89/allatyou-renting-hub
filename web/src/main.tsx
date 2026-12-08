import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import posthog from 'posthog-js'
import './index.css'
import App from './App.tsx'

posthog.init(import.meta.env.VITE_PUBLIC_POSTHOG_KEY, {
  api_host: import.meta.env.VITE_PUBLIC_POSTHOG_HOST,
  capture_pageview: false,
})

// Captura global del evento de instalación PWA: se dispara una sola vez al cargar la página,
// antes de que la ruta /inspections/new se monte (p.ej. si se llega desde /login).
const pwaWindow = window as Window & { __aayInstallPrompt?: Event | null }
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  pwaWindow.__aayInstallPrompt = e
  window.dispatchEvent(new Event('aay-installprompt'))
})
window.addEventListener('appinstalled', () => {
  pwaWindow.__aayInstallPrompt = null
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
