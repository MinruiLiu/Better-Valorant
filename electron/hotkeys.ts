import { app, globalShortcut } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'

import {
  DEFAULT_HOTKEY_BINDINGS,
  hotkeyBindingsHaveUniqueAccelerators,
  mergeHotkeyBindings,
  type HotkeyBindings,
} from '../src/lib/globalHotkeys'

export type HotkeyRuntimeHandlers = {
  onOverlayToggle: () => void
  onPassthroughToggle: () => void
}

export function hotkeysConfigPath(): string {
  return path.join(app.getPath('userData'), 'app-hotkeys.json')
}

export async function loadHotkeyBindings(): Promise<HotkeyBindings> {
  try {
    const raw = await fs.readFile(hotkeysConfigPath(), 'utf8')
    return mergeHotkeyBindings(JSON.parse(raw) as unknown)
  } catch {
    return { ...DEFAULT_HOTKEY_BINDINGS }
  }
}

export async function saveHotkeyBindings(b: HotkeyBindings): Promise<void> {
  await fs.mkdir(path.dirname(hotkeysConfigPath()), { recursive: true })
  await fs.writeFile(hotkeysConfigPath(), JSON.stringify(b, null, 2), 'utf8')
}

/**
 * 先校验整组均可注册，再挂上真实回调。失败时调用方应恢复上一组绑定。
 */
export function applyHotkeyBindings(
  b: HotkeyBindings,
  h: HotkeyRuntimeHandlers,
): { ok: true } | { ok: false; error: string } {
  if (!hotkeyBindingsHaveUniqueAccelerators(b)) {
    return { ok: false, error: '两条快捷键不能相同' }
  }

  globalShortcut.unregisterAll()

  const noop = () => {}
  for (const acc of Object.values(b)) {
    if (!globalShortcut.register(acc, noop)) {
      globalShortcut.unregisterAll()
      return { ok: false, error: `无法注册「${acc}」，可能被占用或格式不受支持` }
    }
    globalShortcut.unregister(acc)
  }

  if (!globalShortcut.register(b.overlayToggle, h.onOverlayToggle)) {
    globalShortcut.unregisterAll()
    return { ok: false, error: `无法注册：${b.overlayToggle}` }
  }
  if (!globalShortcut.register(b.overlayPassthroughToggle, h.onPassthroughToggle)) {
    globalShortcut.unregisterAll()
    return { ok: false, error: `无法注册：${b.overlayPassthroughToggle}` }
  }

  return { ok: true }
}
