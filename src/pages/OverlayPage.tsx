import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'

import { MinimapPinPreview } from '@/components/LineupMinimapPin'
import { LineupAimReadonly } from '@/components/LineupAimReadonly'
import { fetchMapLineupLayoutForDisplayName, type MapLineupLayout, type MapSpawnRawPair } from '@/lib/valorantApiMaps'
import type { MapAgentLineupEntry, MapAgentLineupSide, MapAgentLineupSite } from '@/types/mapAgentNotes'
import type { OverlayLineupsSnapshot } from '@/types/overlayLineups'

const SITES: MapAgentLineupSite[] = ['A', 'B', 'C']

function sideLabel(side: MapAgentLineupSide): string {
  return side === 'attack' ? '进攻' : '防守'
}

type SideFilter = 'all' | MapAgentLineupSide
type SiteFilter = 'all' | MapAgentLineupSite

export function OverlayPage() {
  const [snapshot, setSnapshot] = useState<OverlayLineupsSnapshot | null>(null)
  const [mapLayout, setMapLayout] = useState<MapLineupLayout | null>(null)
  const [mapLoadErr, setMapLoadErr] = useState<string | null>(null)
  const [passthrough, setPassthrough] = useState(true)
  const [sideFilter, setSideFilter] = useState<SideFilter>('all')
  const [siteFilter, setSiteFilter] = useState<SiteFilter>('all')
  const [selectedLineupId, setSelectedLineupId] = useState<string | null>(null)

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return

    void (async () => {
      const [snap, settings] = await Promise.all([
        api.getOverlayLineupsSnapshot(),
        api.getOverlaySettings(),
      ])
      setSnapshot(snap)
      setPassthrough(settings.ignoreMouse)
    })()

    const unsubLineups = api.onOverlayLineupsUpdate((p) => setSnapshot(p))
    const unsubPass = api.onPassthroughSync((locked) => setPassthrough(locked))
    return () => {
      unsubLineups()
      unsubPass()
    }
  }, [])

  const mapName = snapshot?.map ?? null

  useEffect(() => {
    if (!mapName) {
      setMapLayout(null)
      setMapLoadErr(null)
      return
    }
    const ac = new AbortController()
    setMapLoadErr(null)
    fetchMapLineupLayoutForDisplayName(mapName, ac.signal)
      .then((l) => {
        if (!ac.signal.aborted) setMapLayout(l)
      })
      .catch(() => {
        if (!ac.signal.aborted) setMapLoadErr('小地图加载失败')
      })
    return () => ac.abort()
  }, [mapName])

  const spawnRaw = mapLayout?.spawnRaw ?? null
  const minimapSrc = mapLayout?.minimapUrl ?? null

  const filtered = useMemo(() => {
    const entries = snapshot?.entries ?? []
    return entries.filter((e) => {
      if (sideFilter !== 'all' && e.side !== sideFilter) return false
      if (siteFilter !== 'all' && e.site !== siteFilter) return false
      return true
    })
  }, [snapshot, sideFilter, siteFilter])

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedLineupId(null)
      return
    }
    setSelectedLineupId((prev) => (prev && filtered.some((e) => e.id === prev) ? prev : filtered[0].id))
  }, [filtered])

  const activeEntry = useMemo(() => {
    if (filtered.length === 0) return null
    return filtered.find((e) => e.id === selectedLineupId) ?? filtered[0]
  }, [filtered, selectedLineupId])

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
      <div className="pointer-events-auto mx-auto flex max-h-[92vh] w-full max-w-6xl shrink-0 flex-col self-start p-4 sm:p-6">
        <div className="flex max-h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-valorant-border bg-valorant-panel/95 shadow-2xl ring-1 ring-white/5 backdrop-blur-md">
          <div
            className="flex shrink-0 items-center gap-2 border-b border-valorant-border bg-black/50 px-3 py-2"
            style={dragBarStyle}
          >
            <span className="select-none text-xs text-valorant-muted">⋮⋮</span>
            <span className="flex-1 select-none text-xs font-medium text-slate-200">拖动此栏移动窗口</span>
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
            className="shrink-0 border-b border-valorant-border bg-black/40 px-4 py-3"
            style={noDragStyle}
          >
            <p className="text-[11px] uppercase tracking-[0.25em] text-valorant-muted">叠层 · 只读</p>
            <h1 className="mt-1 font-display text-lg font-semibold text-white sm:text-xl">
              {snapshot?.map ?? '—'} · {snapshot?.agent ?? '—'}
            </h1>
            <p className="mt-1 text-xs text-valorant-muted">
              数据来自主窗口地图笔记；在主界面选择地图与叠层特工后按快捷键显示本页。
            </p>
          </div>

          <div className="shrink-0 space-y-3 border-b border-valorant-border bg-black/35 px-4 py-3" style={noDragStyle}>
            <div>
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-valorant-muted">进攻 / 防守</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all' as const, label: '全部' },
                    { id: 'attack' as const, label: '进攻' },
                    { id: 'defense' as const, label: '防守' },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSideFilter(id)}
                    className={[
                      'rounded-lg border px-3 py-1.5 text-xs font-medium transition',
                      sideFilter === id
                        ? 'border-valorant-glow/70 bg-valorant-glow/15 text-valorant-glow'
                        : 'border-valorant-border bg-black/30 text-slate-300 hover:border-white/25',
                    ].join(' ')}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-valorant-muted">区域</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSiteFilter('all')}
                  className={[
                    'rounded-lg border px-3 py-1.5 text-xs font-medium transition',
                    siteFilter === 'all'
                      ? 'border-valorant-glow/70 bg-valorant-glow/15 text-valorant-glow'
                      : 'border-valorant-border bg-black/30 text-slate-300 hover:border-white/25',
                  ].join(' ')}
                >
                  全部
                </button>
                {SITES.map((site) => (
                  <button
                    key={site}
                    type="button"
                    onClick={() => setSiteFilter(site)}
                    className={[
                      'rounded-lg border px-3 py-1.5 text-xs font-medium transition',
                      siteFilter === site
                        ? 'border-valorant-glow/70 bg-valorant-glow/15 text-valorant-glow'
                        : 'border-valorant-border bg-black/30 text-slate-300 hover:border-white/25',
                    ].join(' ')}
                  >
                    {site} 区
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-4"
            style={noDragStyle}
          >
            {!snapshot || !snapshot.map || !snapshot.agent ? (
              <p className="rounded-lg border border-dashed border-valorant-border bg-black/30 px-4 py-8 text-center text-sm text-valorant-muted">
                请在主窗口选择地图与「叠层展示特工」，并确保该图下已有该特工的 lineup 笔记。
              </p>
            ) : filtered.length === 0 ? (
              <p className="rounded-lg border border-dashed border-valorant-border bg-black/30 px-4 py-8 text-center text-sm text-valorant-muted">
                当前筛选下没有 lineup。可尝试将「进攻/防守」或「区域」改为「全部」。
              </p>
            ) : (
              <>
                {filtered.length > 1 ? (
                  <div className="mb-3 shrink-0">
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-valorant-muted">
                      Lineup
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {filtered.map((e) => {
                        const active = e.id === activeEntry?.id
                        return (
                          <button
                            key={e.id}
                            type="button"
                            title={e.name}
                            onClick={() => setSelectedLineupId(e.id)}
                            className={[
                              'max-w-[14rem] truncate rounded-full px-4 py-2 text-sm font-medium transition',
                              active
                                ? 'bg-valorant-accent text-white shadow-valorant'
                                : 'bg-white/5 text-slate-300 hover:bg-white/10',
                            ].join(' ')}
                          >
                            {e.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {activeEntry ? (
                    <OverlayLineupCard
                      entry={activeEntry}
                      minimapSrc={minimapSrc}
                      spawnRaw={spawnRaw}
                      mapLoadErr={mapLoadErr}
                      nameAsTab={filtered.length > 1}
                    />
                  ) : null}
                </div>
              </>
            )}
          </div>

          <p className="shrink-0 border-t border-valorant-border bg-black/45 px-4 py-2 text-[11px] leading-relaxed text-valorant-muted">
            默认开启鼠标穿透；关闭「穿透」后可拖动顶栏移动窗口。快捷键见主界面设置。
          </p>
        </div>
      </div>
    </div>
  )
}

function OverlayLineupCard({
  entry,
  minimapSrc,
  spawnRaw,
  mapLoadErr,
  nameAsTab,
}: {
  entry: MapAgentLineupEntry
  minimapSrc: string | null
  spawnRaw: MapSpawnRawPair | null
  mapLoadErr: string | null
  /** 多条时用上方按钮切换名称，此处不再重复大标题 */
  nameAsTab: boolean
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-valorant-border bg-black/35 shadow-panel">
      <div className="border-b border-valorant-border/80 bg-black/40 px-4 py-2.5">
        {nameAsTab ? (
          <p className="text-[11px] text-valorant-muted">
            {entry.site} 区 · {sideLabel(entry.side)}
          </p>
        ) : (
          <>
            <p className="text-xs font-semibold text-white">{entry.name}</p>
            <p className="mt-0.5 text-[11px] text-valorant-muted">
              {entry.site} 区 · {sideLabel(entry.side)}
            </p>
          </>
        )}
      </div>
      <div className="grid gap-4 p-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-valorant-muted">站位</p>
          {mapLoadErr ? (
            <p className="text-xs text-amber-200/90">{mapLoadErr}</p>
          ) : (
            <MinimapPinPreview
              src={minimapSrc}
              pin={entry.positionPin}
              lineupSide={entry.side}
              spawnRaw={spawnRaw}
              className="w-full max-w-md"
            />
          )}
          {!entry.positionPin && entry.positionLegacy ? (
            <p className="mt-2 whitespace-pre-wrap text-xs text-slate-400">旧版文字：{entry.positionLegacy}</p>
          ) : !entry.positionPin ? (
            <p className="mt-2 text-xs text-valorant-muted">未标记站位</p>
          ) : null}
        </div>
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-valorant-muted">瞄准</p>
          <LineupAimReadonly aim={entry.aim} aimImageFile={entry.aimImageFile} />
        </div>
      </div>
    </div>
  )
}
