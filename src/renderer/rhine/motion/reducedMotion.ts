/** prefers-reduced-motion helper (reactive, SSR-safe). */
import { ref, onBeforeUnmount } from '@common/utils/vueTools'

const query = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null

export const reducedMotion = ref(query?.matches ?? false)

if (query) {
  const onChange = (e: MediaQueryListEvent) => { reducedMotion.value = e.matches }
  if (query.addEventListener) query.addEventListener('change', onChange)
  else query.addListener?.(onChange)
}

export function prefersReducedMotion(): boolean {
  return reducedMotion.value
}

/** Use inside a component when you only need to re-evaluate on change. */
export function useReducedMotion() {
  return reducedMotion
}

/** Small helper for components that register their own listener. */
export function useReducedMotionCleanup() {
  onBeforeUnmount(() => {})
}
