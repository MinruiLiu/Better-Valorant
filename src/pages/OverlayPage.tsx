import { useCallback, useEffect, useState } from 'react'

import type { CSSProperties } from 'react'

import type { Lineup } from '@/types/lineup'

import { LineupCard } from '@/overlay/LineupCard'

export function OverlayPage() {
  const [lineup, setLineup] = useState<Lineup | null>(null)
  const [mapSelected, setMapSelected] = useState<string | null>(null)

  /** true = whole overlay ignores mouse (same as dashboard 「鼠标穿透」) */
  const [passthrough, setPassthrough] = useState(true)

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return

    const unsubLineup = api.onLineupUpdate((next) => setLineup(next))
    void api.getOverlaySettings().then((s) => setPassthrough(s.ignoreMouse))
    const unsubPass = api.onPassthroughSync?.((locked: boolean) => setPassthrough(locked))
    void api.getSelectedMapName?.().then((m) => setMapSelected(m))
    const unsubMap = api.onMapSelectionUpdate?.((m) => setMapSelected(m))

    return () => {
      unsubLineup()
      unsubPass?.()
      unsubMap?.()
    }
  }, [])

  const togglePassthrough = useCallback(() => {
    const api = window.electronAPI
    if (!api) return
    const next = !passthrough
    setPassthrough(next)
    api.setIgnoreMouseEvents(next)
  }, [passthrough])

  const dragBarStyle = { WebkitAppRegion: 'drag' } as CSSProperties
  const noDragStyle = { WebkitAppRegion: 'no-drag' } as CSSProperties

  return (
    <div className="pointer-events-none flex h-full w-full bg-transparent">
      <div className="pointer-events-auto ml-auto mt-auto flex max-h-[85vh] w-full max-w-xl flex-col p-6">
        <div className="overflow-hidden rounded-2xl border border-white/15 shadow-2xl ring-1 ring-white/5">
          <div
            className="flex items-center gap-2 border-b border-white/10 bg-black/75 px-3 py-2 backdrop-blur-md"
            style={dragBarStyle}
          >
            <span className="select-none text-xs text-slate-400">⋮⋮</span>
            <span className="flex-1 select-none text-xs font-medium text-slate-200">
              拖动此栏移动窗口
            </span>
            <button
              type="button"
              style={noDragStyle}
              onClick={() => togglePassthrough()}
              className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/15"
            >
              {passthrough ? '穿透开' : '穿透关'}
            </button>
          </div>

          <div
            className="border-b border-white/10 bg-black/70 px-3 py-1.5"
            style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
          >
            <p className="text-[11px] tracking-wide text-slate-400">
              <span className="text-slate-500">Map selected:</span>{' '}
              <span className="font-semibold text-valorant-glow">{mapSelected ?? 'None'}</span>
            </p>
          </div>

          <LineupCard lineup={lineup} attachChrome />

          <p className="border-t border-white/10 bg-black/50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
            默认开启鼠标穿透以便玩游戏。按 <kbd className="text-valorant-glow">F3</kbd>{' '}
            可切换穿透；关闭穿透后拖动顶栏即可移动。再按{' '}
            <kbd className="text-valorant-glow">F3</kbd> 恢复穿透。
          </p>
        </div>
      </div>
    </div>
  )
}
