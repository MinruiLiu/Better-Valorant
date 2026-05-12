import { useCallback, useEffect, useState } from 'react'

import {
  DEFAULT_HOTKEY_BINDINGS,
  HOTKEY_ACTION_IDS,
  HOTKEY_LABELS,
  formatAcceleratorDisplay,
  mergeHotkeyBindings,
  type HotkeyActionId,
  type HotkeyBindings,
} from '@/lib/globalHotkeys'
import { keyboardEventToAccelerator } from '@/lib/keyboardEventToAccelerator'

type HotkeysSettingsTabProps = {
  /** 设置弹层打开时拉取并展示 */
  settingsOpen: boolean
  onCaptureBlockingEscChange: (blocking: boolean) => void
  onSaved: () => void
}

export function HotkeysSettingsTab({
  settingsOpen,
  onCaptureBlockingEscChange,
  onSaved,
}: HotkeysSettingsTabProps) {
  const [bindings, setBindings] = useState<HotkeyBindings>({ ...DEFAULT_HOTKEY_BINDINGS })
  const [recording, setRecording] = useState<HotkeyActionId | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedOk, setSavedOk] = useState(false)

  const platform = typeof window !== 'undefined' ? window.electronAPI?.platform : undefined

  const load = useCallback(async () => {
    setLoadErr(null)
    const api = window.electronAPI?.getGlobalHotkeys
    if (!api) {
      setLoadErr('仅桌面版 (Electron) 可配置全局快捷键。')
      return
    }
    try {
      const next = await api()
      setBindings(mergeHotkeyBindings(next))
    } catch {
      setLoadErr('读取快捷键失败。')
    }
  }, [])

  useEffect(() => {
    if (!settingsOpen) {
      setRecording(null)
      return
    }
    void load()
  }, [settingsOpen, load])

  useEffect(() => {
    onCaptureBlockingEscChange(Boolean(recording))
    return () => onCaptureBlockingEscChange(false)
  }, [recording, onCaptureBlockingEscChange])

  useEffect(() => {
    if (!recording) return

    const api = window.electronAPI
    let cancelled = false

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setRecording(null)
        return
      }
      e.preventDefault()
      e.stopPropagation()
      const acc = keyboardEventToAccelerator(e)
      if (!acc) return
      setBindings((b) => ({ ...b, [recording]: acc }))
      setRecording(null)
    }

    void api?.suspendHotkeysForCapture?.().then(() => {
      if (cancelled) return
      document.addEventListener('keydown', onKey, { capture: true })
    })

    return () => {
      cancelled = true
      document.removeEventListener('keydown', onKey, { capture: true })
      void api?.resumeHotkeysAfterCapture?.()
    }
  }, [recording])

  const save = async () => {
    setSaveErr(null)
    const api = window.electronAPI?.setGlobalHotkeys
    if (!api) {
      setSaveErr('仅桌面版可保存。')
      return
    }
    setSaving(true)
    try {
      const res = await api(bindings)
      if (!res.ok) {
        setSaveErr(res.error)
        return
      }
      setSavedOk(true)
      window.setTimeout(() => setSavedOk(false), 2200)
      onSaved()
    } catch {
      setSaveErr('保存失败。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-valorant-muted">
        以下为 Electron 全局快捷键（游戏在前台时也可触发）。支持组合键如{' '}
        <span className="text-valorant-glow">Alt+U</span>、<span className="text-valorant-glow">Control+Shift+Q</span>
        等；点击「录制」后会暂时注销全局快捷键以便页面能收到 F2 等按键；请再按下目标组合（需含修饰键如 Alt，或单用 F 键 / 字母 / 数字）；录制中按 Esc 取消。
      </p>

      {loadErr ? <p className="text-xs text-amber-200/90">{loadErr}</p> : null}
      {saveErr ? <p className="text-xs text-red-300/90">{saveErr}</p> : null}
      {savedOk ? <p className="text-xs text-emerald-300/90">已保存并生效。</p> : null}

      <ul className="space-y-3">
        {HOTKEY_ACTION_IDS.map((id) => (
          <li
            key={id}
            className="flex flex-col gap-2 rounded-lg border border-valorant-border bg-black/30 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">{HOTKEY_LABELS[id]}</p>
              <p className="mt-0.5 font-mono text-xs text-valorant-glow">
                {formatAcceleratorDisplay(bindings[id], platform)}
              </p>
            </div>
            <button
              type="button"
              disabled={!window.electronAPI?.getGlobalHotkeys}
              onClick={() => setRecording(id)}
              className={[
                'shrink-0 rounded-md border px-3 py-1.5 text-[11px] font-semibold transition',
                recording === id
                  ? 'border-valorant-glow bg-valorant-glow/20 text-valorant-glow'
                  : 'border-white/20 bg-black/40 text-slate-200 hover:border-valorant-accent/40',
              ].join(' ')}
            >
              {recording === id ? '请按键…' : '点击录制'}
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2 border-t border-valorant-border/60 pt-3">
        <button
          type="button"
          disabled={saving || !window.electronAPI?.setGlobalHotkeys}
          onClick={() => void save()}
          className="rounded-lg bg-valorant-accent px-4 py-2 text-sm font-semibold text-white shadow-valorant hover:brightness-110 disabled:opacity-50"
        >
          {saving ? '保存中…' : '保存快捷键'}
        </button>
        <button
          type="button"
          disabled={Boolean(recording)}
          onClick={() => setBindings({ ...DEFAULT_HOTKEY_BINDINGS })}
          className="rounded-lg border border-valorant-border px-4 py-2 text-sm text-slate-200 hover:bg-white/5 disabled:opacity-50"
        >
          恢复默认 (F2 / F3)
        </button>
      </div>
    </div>
  )
}
