import { computed, readonly, ref, shallowRef } from 'vue'

/** Chromium's install event, which the DOM library does not type. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const promptEvent = shallowRef<InstallPromptEvent>()
const installed = ref(false)
const apple = ref(false)

export const isStandalone = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

// An iPad introduces itself as a Mac; only one of the two has a touchscreen.
export const isAppleTouch = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

/** Called once at startup: the browser offers its prompt a single time. */
export const listenForInstall = () => {
  installed.value = isStandalone()
  apple.value = isAppleTouch()
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    promptEvent.value = event as InstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    promptEvent.value = undefined
  })
}

/**
 * How this browser can install the app: `prompt` opens its own dialog, `steps`
 * means only the player can, from Apple's share menu.
 */
export const useInstall = () => {
  const route = computed<'prompt' | 'steps' | undefined>(() => {
    if (installed.value) return undefined
    if (promptEvent.value) return 'prompt'
    return apple.value ? 'steps' : undefined
  })

  const install = async () => {
    const event = promptEvent.value
    if (!event) return
    // A prompt can only be shown once; the browser fires a fresh event if it may ask again.
    promptEvent.value = undefined
    await event.prompt()
  }

  return { route: readonly(route), install }
}
