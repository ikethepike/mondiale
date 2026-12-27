import { launchScreenLinks } from '~~/lib/launch-screen'
import { isAppleTouch, isStandalone, listenForInstall } from '~~/lib/use-install'

interface LaunchQueue {
  setConsumer(consumer: (launch: { targetURL?: string }) => void): void
}

/** The manifest focuses the open window instead of navigating it, so a launch
 *  only moves the player when it names somewhere other than the front door. */
const followLaunch = ({ targetURL }: { targetURL?: string }) => {
  if (!targetURL) return
  const { origin, pathname, search, href } = new URL(targetURL)
  const frontDoor = pathname === '/' && !search
  const alreadyThere = pathname === location.pathname && pathname !== '/'
  if (origin !== location.origin || frontDoor || alreadyThere) return
  location.assign(href)
}

export default defineNuxtPlugin(nuxtApp => {
  listenForInstall()

  const { launchQueue } = window as Window & { launchQueue?: LaunchQueue }
  launchQueue?.setConsumer(followLaunch)

  if (isStandalone()) void navigator.storage?.persist?.()
  else if (isAppleTouch()) {
    nuxtApp.hook('app:mounted', () =>
      nuxtApp.runWithContext(() => void useHead({ link: launchScreenLinks() }))
    )
  }

  // An installed app can stay open for days: after a deploy, the next page
  // change is a real one, never a swap in the middle of a room.
  let outdated = false
  nuxtApp.hook('app:manifest:update', () => {
    outdated = true
  })
  useRouter().beforeEach((to, from) => {
    if (!outdated || to.path === from.path) return
    location.assign(to.fullPath)
    return false
  })

  if (import.meta.dev || !('serviceWorker' in navigator)) return
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (connection?.saveData) return
  const register = () =>
    navigator.serviceWorker
      .register('/sw.js')
      .catch(error => console.warn('Service worker registration failed', error))
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
})
