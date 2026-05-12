/**
 * 将一次 keydown 转为 Electron `globalShortcut` 加速器字符串（与主进程注册格式一致）。
 * 不支持「先后按两键」的序列，仅支持修饰键 + 单键组合。
 */
export function keyboardEventToAccelerator(e: KeyboardEvent): string | null {
  if (e.repeat) return null

  const modOnly = ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)
  if (modOnly) return null

  const parts: string[] = []
  if (e.ctrlKey) parts.push('Control')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  if (e.metaKey) parts.push('Command')

  const k = baseAcceleratorKey(e)
  if (!k) return null

  if (parts.length === 0) {
    if (k.length === 1 && /[A-Z0-9]/.test(k)) return k
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) return k
    return null
  }

  parts.push(k)
  return parts.join('+')
}

function baseAcceleratorKey(e: KeyboardEvent): string | null {
  const code = e.code
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code

  const byCode: Record<string, string> = {
    Space: 'Space',
    Tab: 'Tab',
    Enter: 'Enter',
    Escape: 'Escape',
    Backspace: 'Backspace',
    Delete: 'Delete',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    Insert: 'Insert',
  }
  if (byCode[code]) return byCode[code]

  if (e.key.length === 1) {
    const ch = e.key.toUpperCase()
    if (/[A-Z0-9]/.test(ch)) return ch
  }

  return null
}
