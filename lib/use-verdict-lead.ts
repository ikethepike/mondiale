import { computed, ref, watch, type ComputedRef } from 'vue'
import { useServerNow } from './use-server-now'

/**
 * Whether a graded question's own verdict beat (a wash, a race) has played, so
 * its result card may show. `landedAt` is the server's stamp for a viewer who
 * never answered here (a reload, the booth); undefined counts from now.
 */
export const useVerdictLead = (options: {
  subject: () => string
  graded: () => boolean
  landedAt: () => number | undefined
  leadMs: () => number
}): ComputedRef<boolean> => {
  const { now } = useServerNow()
  const gradedOn = ref<{ subject: string; at: number }>()
  watch(
    () => (options.graded() ? options.subject() : undefined),
    subject => {
      if (subject === undefined || gradedOn.value?.subject === subject) return
      gradedOn.value = { subject, at: options.landedAt() ?? now.value }
    },
    { immediate: true }
  )
  return computed(() => {
    if (!options.graded()) return false
    const lead = options.leadMs()
    if (!lead) return true
    const graded = gradedOn.value
    return graded?.subject === options.subject() && now.value >= graded.at + lead
  })
}
