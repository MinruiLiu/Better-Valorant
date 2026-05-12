import { useEffect, useState } from 'react'

import { AgentDetectPanel } from '@/components/AgentDetectPanel'
import { MapDetectPanel } from '@/components/MapDetectPanel'
import { HotkeysSettingsTab } from '@/components/settings/HotkeysSettingsTab'

type SettingsTab = 'sync' | 'hotkeys'

type AppSettingsModalProps = {
  open: boolean
  onClose: () => void
  knownMaps: string[]
  currentMap: string | null
  onApplyMap: (map: string) => void
  knownAgents: string[]
  currentAgent: string | null
  onApplyAgent: (agent: string) => void
  /** 快捷键保存成功后刷新主界面展示 */
  onHotkeysUpdated?: () => void
}

function GearIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

export function SettingsGearButton({
  onClick,
  className,
}: {
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="打开设置"
      title="设置"
      className={
        className ??
        'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-valorant-border bg-black/40 text-valorant-muted transition hover:border-valorant-accent hover:text-white focus:outline-none focus:ring-2 focus:ring-valorant-accent/50'
      }
    >
      <GearIcon className="h-5 w-5" />
    </button>
  )
}

export function AppSettingsModal({
  open,
  onClose,
  knownMaps,
  currentMap,
  onApplyMap,
  knownAgents,
  currentAgent,
  onApplyAgent,
  onHotkeysUpdated,
}: AppSettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('sync')
  const [blockEscForHotkeyCapture, setBlockEscForHotkeyCapture] = useState(false)

  useEffect(() => {
    if (!open) {
      setTab('sync')
      setBlockEscForHotkeyCapture(false)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !blockEscForHotkeyCapture) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, blockEscForHotkeyCapture])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-settings-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        aria-label="关闭设置"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[min(85vh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-valorant-border bg-valorant-panel shadow-panel">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-valorant-border px-4 py-3">
          <h2 id="app-settings-title" className="text-lg font-semibold text-white">
            设置
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-valorant-muted transition hover:bg-white/5 hover:text-white"
          >
            关闭
          </button>
        </div>

        <div className="flex shrink-0 gap-1 border-b border-valorant-border px-2 pt-2">
          {(
            [
              { id: 'sync' as const, label: '客户端同步' },
              { id: 'hotkeys' as const, label: '快捷键' },
            ] as const
          ).map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={[
                'rounded-t-md px-3 py-2 text-xs font-semibold uppercase tracking-wide transition',
                tab === id
                  ? 'bg-valorant-glow/15 text-valorant-glow ring-1 ring-valorant-glow/40 ring-b-transparent'
                  : 'text-valorant-muted hover:bg-white/5 hover:text-slate-200',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {tab === 'sync' ? (
            <>
              <p className="text-xs text-valorant-muted">
                从无畏契约本地客户端读取当前地图与特工。地图会应用到主界面左侧列表；特工名需与 valorant-api
                可玩角色列表一致方可应用。
              </p>
              <MapDetectPanel knownMaps={knownMaps} currentMap={currentMap} onApplyMap={onApplyMap} />
              <AgentDetectPanel
                knownAgents={knownAgents}
                currentMap={currentMap}
                currentAgent={currentAgent}
                onApplyAgent={onApplyAgent}
              />
            </>
          ) : (
            <HotkeysSettingsTab
              settingsOpen={open}
              onCaptureBlockingEscChange={setBlockEscForHotkeyCapture}
              onSaved={() => onHotkeysUpdated?.()}
            />
          )}
        </div>
      </div>
    </div>
  )
}
