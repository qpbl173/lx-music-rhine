/**
 * Diagonal decryption / document reveal parameters (RhineLabUI decryption.ts,
 * document-decryption.ts, glass-reveal.ts). 2D helpers only — no WebGL here.
 */

/** DocumentDecryption: total 0.95s, per-line stagger window 0.22s, sweep window 0.78s. */
export const REVEAL = {
  duration: 950,
  lineDelay: 220,
  sweepWindow: 780,
  /** Sweep direction: block uncovers from left to right (translateX 0 → 101%). */
  sweepTo: 101,
} as const

/** Glass frosted → clear constants (used by Phase 3/4 visuals). */
export const GLASS = {
  frostedRoughness: 0.42,
  clearRoughness: 0.025,
  /** Feather band = 24% of card height (0.12 of half-height space). */
  feather: 0.12,
  /** Front travels top (1) → bottom (0) across card height. */
  frostSpan: 0.016,
} as const

/** Diagonal decrypt line path in normalised card space (0..1, origin bottom-left). */
export const DECRYPT_DIAGONAL = {
  base: { from: [-1.6, 0.5], to: [1.98, 3.24] },
  film: { from: [-1.775, 0.54], to: [1.90, 3.158] },
  /** Total duration when played interactively = film timeline compressed by 1.5x ≈ 3.63s. */
  interactiveRate: 1.5,
  interactiveDuration: 3630,
} as const

/** Reveal clarity at normalised height h (0 bottom .. 1 top); clarity 0=frosted, 1=clear. */
export function glassRevealAtHeight(clarity: number, h: number): number {
  const front = 1 - clarity
  const t = (h - (front - GLASS.feather)) / GLASS.feather
  const s = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
  return Math.max(0, Math.min(1, 1 - s))
}

export interface RevealLineTiming {
  delay: number
  sweep: number
}

/** Per-line timing exactly as DocumentDecryption: order/count * 220ms; sweep = remaining window. */
export function revealLineTimings(count: number, duration = REVEAL.duration, lineDelay = REVEAL.lineDelay): RevealLineTiming[] {
  const out: RevealLineTiming[] = []
  for (let order = 0; order < count; order++) {
    const delay = count > 1 ? (order / count) * lineDelay : 0
    out.push({ delay, sweep: Math.max(120, duration - delay) })
  }
  return out
}
