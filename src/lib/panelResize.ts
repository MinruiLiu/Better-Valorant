export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

const LS_MAP = 'better-valorant-ui-map-sidebar-px'
const LS_OVERLAY = 'better-valorant-ui-overlay-px'

export function readStoredWidth(key: typeof LS_MAP | typeof LS_OVERLAY, fallback: number): number {
  if (typeof window === 'undefined') return fallback
  const raw = window.localStorage.getItem(key)
  const n = raw ? Number.parseInt(raw, 10) : NaN
  return Number.isFinite(n) ? n : fallback
}

export function writeStoredWidth(key: typeof LS_MAP | typeof LS_OVERLAY, px: number): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(key, String(Math.round(px)))
}

export { LS_MAP, LS_OVERLAY }
