import { onBeforeUnmount, onMounted, watch } from 'vue'

/** Keeps the screen awake while `active`. The browser drops the lock whenever the page is hidden. */
export const useWakeLock = (active: () => boolean) => {
  let lock: WakeLockSentinel | undefined
  let pending = false
  let mounted = false

  const wanted = () => mounted && active() && document.visibilityState === 'visible'

  const sync = async () => {
    if (pending || !('wakeLock' in navigator)) return
    if (wanted() === (!!lock && !lock.released)) return
    pending = true
    try {
      if (wanted()) lock = await navigator.wakeLock.request('screen')
      else await lock?.release()
    } catch {
      // Refused on low battery.
      pending = false
      return
    }
    pending = false
    await sync()
  }

  watch(active, sync)
  onMounted(() => {
    mounted = true
    document.addEventListener('visibilitychange', sync)
    void sync()
  })
  onBeforeUnmount(() => {
    mounted = false
    document.removeEventListener('visibilitychange', sync)
    void sync()
  })
}
