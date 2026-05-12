import { useCallback, useEffect, useMemo, useState } from 'react'

import { getMaps } from '@/data/index'
import { fetchPlayableAgentDisplayNames } from '@/lib/valorantApiAgents'
import {
  DEFAULT_HOTKEY_BINDINGS,
  formatAcceleratorDisplay,
  mergeHotkeyBindings,
  type HotkeyBindings,
} from '@/lib/globalHotkeys'
import { clamp, LS_MAP, LS_OVERLAY, readStoredWidth, writeStoredWidth } from '@/lib/panelResize'
import { useAppStore } from '@/stores/useAppStore'
import { useMapAgentNotesStore } from '@/stores/useMapAgentNotesStore'
import { MapSidebar } from '@/components/MapSidebar'
import { OverlaySettingsPanel } from '@/components/OverlaySettingsPanel'
import { AppSettingsModal, SettingsGearButton } from '@/components/AppSettingsModal'
import { MapAgentNotesPanel } from '@/components/MapAgentNotesPanel'
import { PanelResizeHandle } from '@/components/PanelResizeHandle'

const MAP_SIDEBAR_MIN = 176
const MAP_SIDEBAR_MAX = 440
const OVERLAY_PANEL_MIN = 240
const OVERLAY_PANEL_MAX = 520

export function HomePage() {
  const maps = useMemo(() => getMaps(), [])

  const selectedMap = useAppStore((s) => s.selectedMap)
  const selectedOverlayAgent = useAppStore((s) => s.selectedOverlayAgent)
  const opacity = useAppStore((s) => s.opacity)
  const clickThroughLocked = useAppStore((s) => s.clickThroughLocked)

  const setSelectedMap = useAppStore((s) => s.setSelectedMap)
  const setSelectedOverlayAgent = useAppStore((s) => s.setSelectedOverlayAgent)
  const setOpacity = useAppStore((s) => s.setOpacity)
  const setClickThroughLocked = useAppStore((s) => s.setClickThroughLocked)

  const sheetsByMap = useMapAgentNotesStore((s) => s.sheetsByMap)

  const [hydrated, setHydrated] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** 设置里「客户端同步」应用到的特工名（不参与 persist） */
  const [settingsSyncedAgent, setSettingsSyncedAgent] = useState<string | null>(null)
  const [playableAgentsForSettings, setPlayableAgentsForSettings] = useState<string[]>([])
  const [hotkeys, setHotkeys] = useState<HotkeyBindings>(() => ({ ...DEFAULT_HOTKEY_BINDINGS }))

  const [mapSidebarWidth, setMapSidebarWidth] = useState(() =>
    clamp(readStoredWidth(LS_MAP, 256), MAP_SIDEBAR_MIN, MAP_SIDEBAR_MAX),
  )
  const [overlayPanelWidth, setOverlayPanelWidth] = useState(() =>
    clamp(readStoredWidth(LS_OVERLAY, 320), OVERLAY_PANEL_MIN, OVERLAY_PANEL_MAX),
  )

  const onMapSidebarResizeDelta = useCallback((dx: number) => {
    setMapSidebarWidth((w) => {
      const next = clamp(w + dx, MAP_SIDEBAR_MIN, MAP_SIDEBAR_MAX)
      writeStoredWidth(LS_MAP, next)
      return next
    })
  }, [])

  const onOverlayPanelResizeDelta = useCallback((dx: number) => {
    setOverlayPanelWidth((w) => {
      const next = clamp(w - dx, OVERLAY_PANEL_MIN, OVERLAY_PANEL_MAX)
      writeStoredWidth(LS_OVERLAY, next)
      return next
    })
  }, [])

  useEffect(() => {
    const ac = new AbortController()
    fetchPlayableAgentDisplayNames(ac.signal)
      .then(setPlayableAgentsForSettings)
      .catch(() => setPlayableAgentsForSettings([]))
    return () => ac.abort()
  }, [])

  const refreshHotkeys = useCallback(() => {
    const api = window.electronAPI
    if (!api?.getGlobalHotkeys) return
    void api.getGlobalHotkeys().then((b) => setHotkeys(mergeHotkeyBindings(b)))
  }, [])

  const agentsOnMap = useMemo(() => {
    if (!selectedMap) return []
    const sheets = sheetsByMap[selectedMap] ?? []
    return [...sheets.map((s) => s.agent)].sort((a, b) => a.localeCompare(b))
  }, [selectedMap, sheetsByMap])

  useEffect(() => {
    if (!selectedMap) {
      setSelectedOverlayAgent(null)
      return
    }
    const agents = agentsOnMap
    if (agents.length === 0) {
      setSelectedOverlayAgent(null)
      return
    }
    const cur = useAppStore.getState().selectedOverlayAgent
    if (cur && !agents.includes(cur)) {
      setSelectedOverlayAgent(agents[0] ?? null)
    } else if (!cur) {
      setSelectedOverlayAgent(agents[0] ?? null)
    }
  }, [selectedMap, agentsOnMap, setSelectedOverlayAgent])

  useEffect(() => {
    const api = window.electronAPI?.broadcastAgentSelection
    api?.(selectedOverlayAgent ?? null)
  }, [selectedOverlayAgent])

  useEffect(() => {
    const api = window.electronAPI?.broadcastOverlayLineups
    if (!api) return
    const map = selectedMap
    const agent = selectedOverlayAgent
    if (!map || !agent) {
      api(null)
      return
    }
    const sheets = sheetsByMap[map] ?? []
    const sheet = sheets.find((s) => s.agent === agent)
    api({
      map,
      agent,
      entries: sheet ? [...sheet.entries] : [],
    })
  }, [selectedMap, selectedOverlayAgent, sheetsByMap])

  useEffect(() => {
    refreshHotkeys()
  }, [refreshHotkeys])

  useEffect(() => {
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    if (maps.length === 0) return
    if (selectedMap && !maps.includes(selectedMap)) {
      setSelectedMap(null)
    }
  }, [hydrated, maps, selectedMap, setSelectedMap])

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.broadcastMapSelection) return
    api.broadcastMapSelection(selectedMap)
  }, [selectedMap])

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    api.setOverlayOpacity(opacity)
  }, [opacity])

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    api.setIgnoreMouseEvents(clickThroughLocked)
  }, [clickThroughLocked])

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.onPassthroughSync) return
    return api.onPassthroughSync((locked) => {
      setClickThroughLocked(locked)
    })
  }, [setClickThroughLocked])

  useEffect(() => {
    const unsub = useAppStore.persist.onFinishHydration(() => {
      const api = window.electronAPI
      if (!api) return
      const state = useAppStore.getState()
      api.setOverlayOpacity(state.opacity)
      api.setIgnoreMouseEvents(state.clickThroughLocked)
      if (api.broadcastMapSelection) {
        api.broadcastMapSelection(state.selectedMap)
      }
      if (api.broadcastAgentSelection) {
        api.broadcastAgentSelection(state.selectedOverlayAgent ?? null)
      }
      if (api.broadcastOverlayLineups) {
        const map = state.selectedMap
        const agent = state.selectedOverlayAgent
        if (!map || !agent) {
          api.broadcastOverlayLineups(null)
        } else {
          const sheets = useMapAgentNotesStore.getState().sheetsByMap[map] ?? []
          const sheet = sheets.find((s) => s.agent === agent)
          api.broadcastOverlayLineups({
            map,
            agent,
            entries: sheet ? [...sheet.entries] : [],
          })
        }
      }
    })
    return unsub
  }, [])

  const hkPlatform = window.electronAPI?.platform

  return (
    <div className="flex h-full min-h-0 bg-valorant-bg text-slate-100">
      <div
        className="relative flex shrink-0 flex-col"
        style={{ width: mapSidebarWidth }}
      >
        <MapSidebar
          maps={maps}
          selectedMap={selectedMap}
          onSelectMap={setSelectedMap}
        />
        <PanelResizeHandle
          edge="right"
          ariaLabel="拖拽调整地图栏宽度"
          onResizeDelta={onMapSidebarResizeDelta}
        />
      </div>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-valorant-border bg-valorant-panel/80 px-6 py-4 backdrop-blur">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-valorant-muted">地图笔记</p>
            <h1 className="font-display text-2xl font-semibold text-white">Better Valorant</h1>
          </div>
          <div className="rounded-lg border border-valorant-border bg-black/30 px-4 py-2 text-sm text-valorant-muted">
            叠层：
            <span className="text-valorant-glow font-semibold">
              {formatAcceleratorDisplay(hotkeys.overlayToggle, hkPlatform)}
            </span>
            显示 / 隐藏 ·
            <span className="mx-1 text-valorant-glow font-semibold">
              {formatAcceleratorDisplay(hotkeys.overlayPassthroughToggle, hkPlatform)}
            </span>
            鼠标穿透 · 不注入游戏进程
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto border-b border-valorant-border px-6 py-3">
          <MapAgentNotesPanel selectedMap={selectedMap} />
        </div>
      </main>

      <div
        className="relative flex shrink-0 flex-col"
        style={{ width: overlayPanelWidth }}
      >
        <PanelResizeHandle
          edge="left"
          ariaLabel="拖拽调整叠层工具栏宽度"
          onResizeDelta={onOverlayPanelResizeDelta}
        />
        <OverlaySettingsPanel
          opacity={opacity}
          clickThroughLocked={clickThroughLocked}
          onOpacityChange={setOpacity}
          onClickThroughLockedChange={setClickThroughLocked}
          headerExtra={<SettingsGearButton onClick={() => setSettingsOpen(true)} />}
          overlayToggleAccelerator={formatAcceleratorDisplay(hotkeys.overlayToggle, hkPlatform)}
          passthroughToggleAccelerator={formatAcceleratorDisplay(hotkeys.overlayPassthroughToggle, hkPlatform)}
          agentsOnMap={agentsOnMap}
        />
      </div>

      <AppSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        knownMaps={maps}
        currentMap={selectedMap}
        onApplyMap={setSelectedMap}
        knownAgents={playableAgentsForSettings}
        currentAgent={settingsSyncedAgent}
        onApplyAgent={setSettingsSyncedAgent}
        onHotkeysUpdated={refreshHotkeys}
      />
    </div>
  )
}
