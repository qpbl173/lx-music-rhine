/** Theme Wave: row 34ms / column 110ms, cap 600ms, card 580ms, background 850ms. */
export const THEME_WAVE = {
  rowDelay: 34,
  colDelay: 110,
  maxDelay: 600,
  cardDuration: 580,
  backgroundDuration: 850,
} as const

export function waveDelay(index: number, kind: 'row' | 'col' = 'row'): number {
  const step = kind === 'col' ? THEME_WAVE.colDelay : THEME_WAVE.rowDelay
  return Math.min(THEME_WAVE.maxDelay, index * step)
}

export function waveStyle(index: number, kind: 'row' | 'col' = 'row'): Record<string, string> {
  return { '--rhine-wave-delay': `${waveDelay(index, kind)}ms` }
}
