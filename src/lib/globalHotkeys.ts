export const HOTKEY_ACTION_IDS = ['overlayToggle', 'overlayPassthroughToggle'] as const

export type HotkeyActionId = (typeof HOTKEY_ACTION_IDS)[number]

/** Electron `globalShortcut` 加速器字符串，例如 `F2`、`Alt+U`、`Control+Shift+Q` */
export type HotkeyBindings = Record<HotkeyActionId, string>

export const DEFAULT_HOTKEY_BINDINGS: HotkeyBindings = {
  overlayToggle: 'F2',
  overlayPassthroughToggle: 'F3',
}

export const HOTKEY_LABELS: Record<HotkeyActionId, string> = {
  overlayToggle: '显示 / 隐藏叠层',
  overlayPassthroughToggle: '切换叠层鼠标穿透',
}

export function mergeHotkeyBindings(raw: unknown): HotkeyBindings {
  const out = { ...DEFAULT_HOTKEY_BINDINGS }
  if (!raw || typeof raw !== 'object') return out
  const o = raw as Record<string, unknown>
  for (const id of HOTKEY_ACTION_IDS) {
    const v = o[id]
    if (typeof v === 'string' && v.trim()) out[id] = v.trim()
  }
  return out
}

export function hotkeyBindingsHaveUniqueAccelerators(b: HotkeyBindings): boolean {
  const vals = Object.values(b)
  return new Set(vals).size === vals.length
}

/** 状态栏等展示用（Command → Win / ⌘） */
export function formatAcceleratorDisplay(acc: string, platform?: string): string {
  if (platform === 'darwin') return acc.replace(/Command/g, '⌘')
  return acc.replace(/Command/g, 'Win')
}
