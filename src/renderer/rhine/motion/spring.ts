/** Critically damped spring from RhineLabUI motion.ts `damp`. */
export interface Spring {
  value: number
  velocity: number
}

export function createSpring(value = 0): Spring {
  return { value, velocity: 0 }
}

/** Advance spring toward target. rate ~ stiffness (e.g. 7 for return, 35 reduced). */
export function dampSpring(s: Spring, target: number, rate: number, dt: number): number {
  const delta = s.value - target
  const impulse = s.velocity + rate * delta
  const decay = Math.exp(-rate * dt)
  s.value = target + (delta + impulse * dt) * decay
  s.velocity = (s.velocity - rate * impulse * dt) * decay
  return s.value
}

/** Exponential settle used by RhineLabUI clarity decay (rate 9 → ~0.2s). */
export function decayTo(current: number, target: number, rate: number, dt: number): number {
  const next = target + (current - target) * Math.exp(-rate * dt)
  return Math.abs(next - target) < 0.0005 ? target : next
}
