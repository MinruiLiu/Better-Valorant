import type { ReactNode } from 'react'

import { useAppStore } from '@/stores/useAppStore'

type OverlaySettingsPanelProps = {
  opacity: number
  clickThroughLocked: boolean
  onOpacityChange: (value: number) => void
  onClickThroughLockedChange: (value: boolean) => void
  /** 例如右上角齿轮，打开应用级设置（客户端同步等） */
  headerExtra?: ReactNode
  /** 与主进程全局快捷键一致，用于文案展示 */
  overlayToggleAccelerator?: string
  passthroughToggleAccelerator?: string
  /** 当前地图下已有笔记的特工，供叠层只读展示选择 */
  agentsOnMap: string[]
  className?: string
}

export function OverlaySettingsPanel({
  opacity,
  clickThroughLocked,
  onOpacityChange,
  onClickThroughLockedChange,
  headerExtra,
  overlayToggleAccelerator = 'F2',
  passthroughToggleAccelerator = 'F3',
  agentsOnMap,
  className,
}: OverlaySettingsPanelProps) {
  const selectedOverlayAgent = useAppStore((s) => s.selectedOverlayAgent)
  const setSelectedOverlayAgent = useAppStore((s) => s.setSelectedOverlayAgent)
  const selectedMap = useAppStore((s) => s.selectedMap)

  return (
    <aside
      className={[
        'flex min-h-0 min-w-0 flex-1 flex-col border-l border-valorant-border bg-valorant-panel/95 shadow-panel',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="border-b border-valorant-border px-4 py-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.25em] text-valorant-muted">
              Overlay
            </p>
            <p className="mt-1 text-lg font-semibold text-white">叠层设置</p>
          </div>
          {headerExtra ? <div className="shrink-0 pt-0.5">{headerExtra}</div> : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
        <label className="flex flex-col gap-2 rounded-xl border border-valorant-border bg-black/30 p-4">
          <span className="text-sm font-medium text-slate-100">叠层展示特工</span>
          <p className="text-xs leading-relaxed text-valorant-muted">
            叠层窗口只读展示该特工在本图保存的全部 lineup（站位 + 瞄准）。需先在中间栏地图笔记里添加该特工并保存 lineup。
          </p>
          <select
            value={selectedOverlayAgent ?? ''}
            onChange={(e) => setSelectedOverlayAgent(e.target.value || null)}
            disabled={!selectedMap || agentsOnMap.length === 0}
            className="rounded-md border border-valorant-border bg-black/40 px-2 py-2 text-sm text-white outline-none focus:border-valorant-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="">{selectedMap ? '选择特工…' : '请先选择地图'}</option>
            {agentsOnMap.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-3 rounded-xl border border-valorant-border bg-black/30 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-100">不透明度</span>
            <span className="rounded-md bg-white/5 px-2 py-0.5 text-xs text-valorant-muted">
              {Math.round(opacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.01}
            value={opacity}
            onChange={(event) => onOpacityChange(Number(event.target.value))}
            className="accent-valorant-accent"
          />
          <p className="text-xs leading-relaxed text-valorant-muted">
            调整透明叠层的整体透明度；过低可能影响辨识度。
          </p>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-valorant-border bg-black/30 p-4">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-valorant-border bg-black text-valorant-accent focus:ring-valorant-accent"
            checked={clickThroughLocked}
            onChange={(event) => onClickThroughLockedChange(event.target.checked)}
          />
          <span>
            <span className="block text-sm font-semibold text-white">鼠标穿透全屏叠层</span>
            <span className="mt-1 block text-xs leading-relaxed text-valorant-muted">
              开启时叠层通过 Electron
              忽略全部鼠标事件，你可正常点击游戏或其它窗口；关闭此项才可点到叠层内的卡片（例如拖拽）。
            </span>
          </span>
        </label>

        <div className="rounded-xl border border-dashed border-valorant-border bg-black/20 p-4 text-xs leading-relaxed text-valorant-muted">
          <p className="font-semibold text-slate-200">快捷键</p>
          <p className="mt-2">
            <span className="text-valorant-glow font-semibold">{overlayToggleAccelerator}</span>
            ：切换叠层显示 / 隐藏
          </p>
          <p className="mt-2">
            <span className="text-valorant-glow font-semibold">{passthroughToggleAccelerator}</span>
            ：切换鼠标穿透（关闭后可拖动叠层顶栏移动窗口）
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            可在应用设置 →「快捷键」中修改；组合键如 Alt+U 亦支持。
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            本应用仅使用独立透明窗口叠在游戏上方，不读取、不注入 Valorant 进程。
          </p>
          <p className="mt-3 border-t border-valorant-border/60 pt-3 font-semibold text-slate-200">
            叠层盖不住游戏？
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            若使用<strong className="text-slate-300">独占全屏</strong>
            （Exclusive Fullscreen），系统通常不会让其它窗口画在最上层。请在 Valorant
            图像设置里改为<strong className="text-slate-300">窗口全屏 / 无边框窗口</strong>
            （Windowed Fullscreen / Borderless），再按{' '}
            <span className="text-valorant-glow">{overlayToggleAccelerator}</span> 显示叠层。程序会在显示时自动再次置顶（moveTop）。
          </p>
        </div>
      </div>
    </aside>
  )
}
