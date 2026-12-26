import { onBeforeUnmount, watch, type Ref } from 'vue'

const WHEEL_LINE_PX = 16

const canScroll = (element: Element, deltaY: number): boolean => {
  if (!/auto|scroll/.test(getComputedStyle(element).overflowY)) return false
  const travel = element.scrollHeight - element.clientHeight
  return deltaY > 0 ? element.scrollTop < travel - 1 : element.scrollTop > 0
}

const covers = (element: Element, x: number, y: number): boolean => {
  const { left, right, top, bottom } = element.getBoundingClientRect()
  return x >= left && x <= right && y >= top && y <= bottom
}

/**
 * Wheel and drag scrolling for an `inert` subtree, which the browser never
 * hit-tests: the innermost scroller under the pointer with room left moves.
 * Nothing else reaches the subtree. The host needs `touch-action: none`.
 */
export const useInertScroll = (host: Ref<HTMLElement | undefined>) => {
  const scrollAt = (x: number, y: number, deltaY: number) => {
    if (!deltaY) return
    const scroller = [...(host.value?.querySelectorAll('[inert] *') ?? [])].findLast(
      element => covers(element, x, y) && canScroll(element, deltaY)
    )
    if (scroller) scroller.scrollTop += deltaY
  }

  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey) return
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_PX : 1
    scrollAt(event.clientX, event.clientY, event.deltaY * unit)
  }

  let drag: { pointerId: number; x: number; y: number; lastY: number } | undefined
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return
    const { pointerId, clientX: x, clientY: y } = event
    drag = { pointerId, x, y, lastY: y }
  }
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== drag?.pointerId) return
    scrollAt(drag.x, drag.y, drag.lastY - event.clientY)
    drag.lastY = event.clientY
  }
  const onPointerEnd = (event: PointerEvent) => {
    if (event.pointerId === drag?.pointerId) drag = undefined
  }

  let listeners: AbortController | undefined
  watch(host, element => {
    listeners?.abort()
    if (!element) return
    listeners = new AbortController()
    const { signal } = listeners
    element.addEventListener('wheel', onWheel, { passive: true, signal })
    element.addEventListener('pointerdown', onPointerDown, { signal })
    element.addEventListener('pointermove', onPointerMove, { signal })
    element.addEventListener('pointerup', onPointerEnd, { signal })
    element.addEventListener('pointercancel', onPointerEnd, { signal })
  })
  onBeforeUnmount(() => listeners?.abort())
}
