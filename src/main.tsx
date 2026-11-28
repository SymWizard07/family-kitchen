import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'

declare const __FK_BUILD_ID__: string

const BUILD_KEY = 'fk-build-id'
const buildId = typeof __FK_BUILD_ID__ === 'string' ? __FK_BUILD_ID__ : 'dev'

async function bustStaleDeployCache(): Promise<boolean> {
  if (!import.meta.env.PROD) return false
  let previous: string | null = null
  try {
    previous = localStorage.getItem(BUILD_KEY)
  } catch {
    previous = null
  }
  if (!previous || previous === buildId) {
    try {
      localStorage.setItem(BUILD_KEY, buildId)
    } catch {
      // ignore
    }
    return false
  }

  try {
    localStorage.setItem(BUILD_KEY, buildId)
  } catch {
    // ignore
  }

  // New GH Pages deploy while an old service worker still owns the tab.
  if ('caches' in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  }
  const regs = await navigator.serviceWorker?.getRegistrations()
  if (regs?.length) {
    await Promise.all(regs.map((reg) => reg.unregister()))
  }
  return true
}

void (async () => {
  const reloaded = await bustStaleDeployCache()
  if (reloaded) {
    window.location.reload()
    return
  }

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      const check = () => {
        void registration.update()
      }
      // Phones keep the PWA open; poll so GH Pages deploys land without a reinstall.
      window.setInterval(check, 60_000)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
      window.addEventListener('focus', check)
    },
  })

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})()
