import { useEffect, useMemo, useState } from 'react'
import {
  findLineup,
  getAbilitiesFor,
  getAgentsForMap,
  getMaps,
} from '@/data/index'
import { useAppStore } from '@/stores/useAppStore'
import { MapSidebar } from '@/components/MapSidebar'
import { SelectorBar } from '@/components/SelectorBar'
import { LineupPanel } from '@/components/LineupPanel'
import { OverlaySettingsPanel } from '@/components/OverlaySettingsPanel'
import { AgentDetectPanel } from '@/components/AgentDetectPanel'
import { MapDetectPanel } from '@/components/MapDetectPanel'

export function HomePage() {
  const maps = useMemo(() => getMaps(), [])

  const selectedMap = useAppStore((s) => s.selectedMap)
  const selectedAgent = useAppStore((s) => s.selectedAgent)
  const selectedAbility = useAppStore((s) => s.selectedAbility)
  const opacity = useAppStore((s) => s.opacity)
  const clickThroughLocked = useAppStore((s) => s.clickThroughLocked)

  const setSelectedMap = useAppStore((s) => s.setSelectedMap)
  const setSelectedAgent = useAppStore((s) => s.setSelectedAgent)
  const setSelectedAbility = useAppStore((s) => s.setSelectedAbility)
  const setOpacity = useAppStore((s) => s.setOpacity)
  const setClickThroughLocked = useAppStore((s) => s.setClickThroughLocked)

  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!selectedMap) {
      setSelectedAgent(null)
      setSelectedAbility(null)
    }
  }, [selectedMap, setSelectedAgent, setSelectedAbility])

  useEffect(() => {
    if (!hydrated) return
    if (maps.length === 0) return
    if (selectedMap && !maps.includes(selectedMap)) {
      setSelectedMap(null)
    }
  }, [hydrated, maps, selectedMap, setSelectedMap])

  const agents = useMemo(
    () => (selectedMap ? getAgentsForMap(selectedMap) : []),
    [selectedMap],
  )

  useEffect(() => {
    if (!selectedMap) return
    if (agents.length === 0) {
      setSelectedAgent(null)
      setSelectedAbility(null)
      return
    }
    if (!selectedAgent || !agents.includes(selectedAgent)) {
      setSelectedAgent(agents[0])
    }
  }, [selectedMap, agents, selectedAgent, setSelectedAgent, setSelectedAbility])

  const abilities = useMemo(
    () =>
      selectedMap && selectedAgent ? getAbilitiesFor(selectedMap, selectedAgent) : [],
    [selectedMap, selectedAgent],
  )

  useEffect(() => {
    if (!selectedMap || !selectedAgent) return
    if (abilities.length === 0) {
      setSelectedAbility(null)
      return
    }
    if (!selectedAbility || !abilities.includes(selectedAbility)) {
      setSelectedAbility(abilities[0])
    }
  }, [selectedMap, selectedAgent, abilities, selectedAbility, setSelectedAbility])

  const lineup = useMemo(() => {
    if (!selectedMap || !selectedAgent || !selectedAbility) return null
    return findLineup(selectedMap, selectedAgent, selectedAbility)
  }, [selectedMap, selectedAgent, selectedAbility])

  useEffect(() => {
    const api = window.electronAPI
    if (!api || !lineup) return
    api.broadcastLineup(lineup)
  }, [lineup])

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
      const lu =
        state.selectedMap && state.selectedAgent && state.selectedAbility
          ? findLineup(state.selectedMap, state.selectedAgent, state.selectedAbility)
          : null
      if (lu) api.broadcastLineup(lu)
      if (api.broadcastMapSelection) {
        api.broadcastMapSelection(state.selectedMap)
      }
    })
    return unsub
  }, [])

  return (
    <div className="flex h-full min-h-0 bg-valorant-bg text-slate-100">
      <MapSidebar
        maps={maps}
        selectedMap={selectedMap}
        onSelectMap={setSelectedMap}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-valorant-border bg-valorant-panel/80 px-6 py-4 backdrop-blur">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-valorant-muted">
              Lineup Viewer
            </p>
            <h1 className="font-display text-2xl font-semibold text-white">
              Better Valorant
            </h1>
          </div>
          <div className="rounded-lg border border-valorant-border bg-black/30 px-4 py-2 text-sm text-valorant-muted">
            叠层快捷键：<span className="text-valorant-glow font-semibold">F2</span>{' '}
            显示 / 隐藏 · 不注入游戏进程
          </div>
        </header>

        <div className="space-y-3 border-b border-valorant-border px-6 py-3">
          <MapDetectPanel
            knownMaps={maps}
            currentMap={selectedMap}
            onApplyMap={setSelectedMap}
          />
          <AgentDetectPanel
            knownAgents={agents}
            currentMap={selectedMap}
            currentAgent={selectedAgent}
            onApplyAgent={setSelectedAgent}
          />
        </div>

        <SelectorBar
          mapSelected={Boolean(selectedMap)}
          agents={agents}
          abilities={abilities}
          selectedAgent={selectedAgent}
          selectedAbility={selectedAbility}
          onSelectAgent={setSelectedAgent}
          onSelectAbility={setSelectedAbility}
        />

        <div className="min-h-0 flex-1 overflow-hidden p-6">
          <LineupPanel lineup={lineup} />
        </div>
      </main>

      <OverlaySettingsPanel
        opacity={opacity}
        clickThroughLocked={clickThroughLocked}
        onOpacityChange={setOpacity}
        onClickThroughLockedChange={setClickThroughLocked}
      />
    </div>
  )
}
