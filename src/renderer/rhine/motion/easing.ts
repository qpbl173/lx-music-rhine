/** Easing curves extracted from RhineLabUI (see docs/RHINE_DESIGN_SPEC.md §5). */

export const clamp01 = (t: number) => Math.max(0, Math.min(1, t))

/** smootherstep used by RhineLabUI theme wave / settling wave. */
export const smooth = (t: number): number => {
  t = clamp01(t)
  return t * t * t * (10 + t * (-15 + 6 * t))
}

/** DocumentDecryption curve: fast accelerate, sharp exit, long decelerate, no overshoot. */
export function easeInOutQuintish(t: number): number {
  t = clamp01(t)
  if (t < 0.2) return 0.4 * (t / 0.2) ** 2
  return 1 - 0.6 * ((1 - t) / 0.8) ** (16 / 3)
}

/** Standard ease-out for UI state changes. */
export const easeOut = (t: number): number => 1 - (1 - clamp01(t)) ** 3
