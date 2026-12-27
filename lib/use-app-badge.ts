import { onBeforeUnmount, onMounted, watch } from 'vue'

/** Dots the installed app's icon while `needed` is true and the app is out of sight. */
export const useAppBadge = (needed: () => boolean) => {
  const show = (on: boolean) => {
    if (!('setAppBadge' in navigator)) return
    // Rejects where the platform ties badges to a notification permission.
    const change = on ? navigator.setAppBadge() : navigator.clearAppBadge()
    change.catch(() => undefined)
  }
  const sync = () => show(needed() && document.visibilityState === 'hidden')

  watch(needed, sync)
  onMounted(() => document.addEventListener('visibilitychange', sync))
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', sync)
    show(false)
  })
}
