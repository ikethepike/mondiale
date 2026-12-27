import { onBeforeUnmount, onMounted, ref } from 'vue'

/** Whether the browser believes it has a network at all. */
export const useOnline = () => {
  const online = ref(true)
  const read = () => (online.value = navigator.onLine)
  onMounted(() => {
    read()
    window.addEventListener('online', read)
    window.addEventListener('offline', read)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('online', read)
    window.removeEventListener('offline', read)
  })
  return online
}
