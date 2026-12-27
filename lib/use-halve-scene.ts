import { shallowRef, watch } from 'vue'
import { loadHalveScene, type HalveScene } from '~~/lib/halve'
import type { GameVariant } from '~~/types/game.types'

/** A region's frame and fields, once their chunks land. */
export const useHalveScene = (region: () => GameVariant | undefined) => {
  const scene = shallowRef<HalveScene>()
  watch(
    region,
    async next => {
      if (!next) return
      const loaded = await loadHalveScene(next)
      if (region() === next) scene.value = loaded
    },
    { immediate: true }
  )
  return scene
}
