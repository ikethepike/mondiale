import { onScopeDispose, ref } from 'vue'

const FLASH_MS = 1800

/** One line of feedback that clears itself; a newer one replaces it. */
export const useFlash = () => {
  const feedback = ref('')
  let timeout: ReturnType<typeof setTimeout> | undefined
  const flash = (message: string) => {
    feedback.value = message
    clearTimeout(timeout)
    timeout = setTimeout(() => (feedback.value = ''), FLASH_MS)
  }
  onScopeDispose(() => clearTimeout(timeout))
  return { feedback, flash }
}
