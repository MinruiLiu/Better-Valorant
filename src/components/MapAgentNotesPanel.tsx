import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react'

import { MinimapPinEditor, MinimapPinPreview } from '@/components/LineupMinimapPin'
import { LineupAimReadonly } from '@/components/LineupAimReadonly'
import { fetchPlayableAgentDisplayNames } from '@/lib/valorantApiAgents'
import {
  canUseLineupAimImage,
  deleteLineupAimImageFile,
  resolveLineupAimImageUrl,
  saveLineupAimImageFromFile,
} from '@/lib/lineupAimImage'
import { fetchMapLineupLayoutForDisplayName, type MapLineupLayout, type MapSpawnRawPair } from '@/lib/valorantApiMaps'
import type {
  LineupPinSize,
  LineupPositionPin,
  LineupStarColor,
  MapAgentLineupEntry,
  MapAgentLineupSide,
  MapAgentLineupSite,
} from '@/types/mapAgentNotes'
import { useMapAgentNotesStore } from '@/stores/useMapAgentNotesStore'

type MapAgentNotesPanelProps = {
  selectedMap: string | null
}

type CatalogStatus = 'loading' | 'ready' | 'error'

const SITES: MapAgentLineupSite[] = ['A', 'B', 'C']

async function deleteStoredAimImagesForEntries(entries: readonly MapAgentLineupEntry[]) {
  await Promise.all(
    entries.map((e) => (e.aimImageFile ? deleteLineupAimImageFile(e.aimImageFile) : Promise.resolve(false))),
  )
}

function sideLabel(side: MapAgentLineupSide): string {
  return side === 'attack' ? '进攻' : '防守'
}

function emptyForm() {
  return {
    name: '',
    site: 'A' as MapAgentLineupSite,
    side: 'attack' as MapAgentLineupSide,
    positionPin: null as LineupPositionPin | null,
    aim: '',
    aimImageFile: undefined as string | undefined,
  }
}

type FormState = ReturnType<typeof emptyForm>

type LineupFormFieldsProps = {
  form: FormState
  setForm: Dispatch<SetStateAction<FormState>>
  starDraftColor: LineupStarColor
  setStarDraftColor: (c: LineupStarColor) => void
  starDraftPinSize: LineupPinSize
  setStarDraftPinSize: (s: LineupPinSize) => void
  minimapSrc: string | null
  spawnRaw: MapSpawnRawPair | null
  lineupSide: MapAgentLineupSide
  minimapLoading?: boolean
}

function LineupFormFields({
  form,
  setForm,
  starDraftColor,
  setStarDraftColor,
  starDraftPinSize,
  setStarDraftPinSize,
  minimapSrc,
  spawnRaw,
  lineupSide,
  minimapLoading = false,
}: LineupFormFieldsProps) {
  const aimFileInputRef = useRef<HTMLInputElement>(null)
  const [aimImgUrl, setAimImgUrl] = useState<string | null>(null)
  const [aimUploadErr, setAimUploadErr] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const fn = form.aimImageFile
    if (!fn) {
      setAimImgUrl(null)
      return
    }
    resolveLineupAimImageUrl(fn).then((u) => {
      if (!cancelled) setAimImgUrl(u)
    })
    return () => {
      cancelled = true
    }
  }, [form.aimImageFile])

  const onPickAimImage = async (e: ChangeEvent<HTMLInputElement>) => {
    setAimUploadErr(null)
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setAimUploadErr('请选择图片文件')
      return
    }
    if (!canUseLineupAimImage()) {
      setAimUploadErr('图片保存需使用桌面应用 (Electron)')
      return
    }
    const prev = form.aimImageFile
    const saved = await saveLineupAimImageFromFile(file)
    if (!saved) {
      setAimUploadErr('保存图片失败')
      return
    }
    if (prev) await deleteLineupAimImageFile(prev)
    setForm((f) => ({ ...f, aimImageFile: saved.fileName }))
  }

  const clearAimImage = async () => {
    setAimUploadErr(null)
    const prev = form.aimImageFile
    if (prev) await deleteLineupAimImageFile(prev)
    setForm((f) => ({ ...f, aimImageFile: undefined }))
  }

  return (
    <>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] text-valorant-muted">
          名称 <span className="text-red-300">*</span>
        </span>
        <input
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="例如：A 大闪"
          className="rounded-md border border-valorant-border bg-black/40 px-2 py-1.5 text-sm text-white outline-none focus:border-valorant-accent"
        />
      </label>

      <div className="flex flex-col gap-1">
        <span className="text-[11px] text-valorant-muted">区域</span>
        <div className="flex flex-wrap gap-2">
          {SITES.map((site) => (
            <button
              key={site}
              type="button"
              onClick={() => setForm((f) => ({ ...f, site }))}
              className={[
                'rounded-lg border px-3 py-1.5 text-sm font-medium transition',
                form.site === site
                  ? 'border-valorant-glow/70 bg-valorant-glow/15 text-valorant-glow'
                  : 'border-valorant-border bg-black/30 text-slate-300 hover:border-white/25',
              ].join(' ')}
            >
              {site}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[11px] text-valorant-muted">进攻 / 防守</span>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { side: 'attack' as const, label: '进攻' },
              { side: 'defense' as const, label: '防守' },
            ] as const
          ).map(({ side, label }) => (
            <button
              key={side}
              type="button"
              onClick={() => setForm((f) => ({ ...f, side }))}
              className={[
                'rounded-lg border px-3 py-1.5 text-sm font-medium transition',
                form.side === side
                  ? 'border-valorant-glow/70 bg-valorant-glow/15 text-valorant-glow'
                  : 'border-valorant-border bg-black/30 text-slate-300 hover:border-white/25',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div>
          <span className="text-[11px] text-valorant-muted">站位（战术小地图）</span>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
            底图来自 valorant-api；根据当前「进攻 / 防守」尽量把对应出生点旋到下方（需 API 含攻守 Spawn 坐标）。
          </p>
        </div>
        {minimapLoading ? (
          <p className="rounded-md border border-dashed border-white/15 bg-black/30 px-3 py-6 text-center text-xs text-valorant-muted">
            正在加载小地图…
          </p>
        ) : (
          <MinimapPinEditor
            src={minimapSrc}
            pin={form.positionPin}
            lineupSide={lineupSide}
            spawnRaw={spawnRaw}
            draftColor={starDraftColor}
            onDraftColorChange={setStarDraftColor}
            draftPinSize={starDraftPinSize}
            onDraftPinSizeChange={setStarDraftPinSize}
            onPinChange={(next) => setForm((f) => ({ ...f, positionPin: next }))}
          />
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div>
          <span className="text-[11px] text-valorant-muted">瞄准哪里</span>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
            可写文字说明，也可上传一张示意图（保存在本机用户目录，仅 Electron 有效）。
          </p>
        </div>
        <textarea
          value={form.aim}
          onChange={(e) => setForm((f) => ({ ...f, aim: e.target.value }))}
          rows={3}
          placeholder="准星瞄点、参照物等"
          className="resize-y rounded-md border border-valorant-border bg-black/40 px-2 py-1.5 text-sm text-white outline-none focus:border-valorant-accent"
        />
        <input ref={aimFileInputRef} type="file" accept="image/*" className="hidden" onChange={onPickAimImage} />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => aimFileInputRef.current?.click()}
            className="rounded-md border border-white/20 bg-black/35 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-valorant-accent/40 hover:bg-black/50"
          >
            上传图片
          </button>
          {form.aimImageFile ? (
            <button
              type="button"
              onClick={() => void clearAimImage()}
              className="rounded-md border border-red-500/35 px-2.5 py-1 text-[11px] text-red-200/90 hover:bg-red-950/30"
            >
              移除图片
            </button>
          ) : null}
        </div>
        {aimUploadErr ? <p className="text-[11px] text-amber-200/90">{aimUploadErr}</p> : null}
        {aimImgUrl ? (
          <img
            src={aimImgUrl}
            alt="瞄准示意预览"
            className="max-h-48 w-auto max-w-full rounded-md border border-white/10 object-contain"
          />
        ) : null}
      </div>
    </>
  )
}

export function MapAgentNotesPanel({ selectedMap }: MapAgentNotesPanelProps) {
  const sheetsByMap = useMapAgentNotesStore((s) => s.sheetsByMap)
  const addSheet = useMapAgentNotesStore((s) => s.addSheet)
  const removeSheet = useMapAgentNotesStore((s) => s.removeSheet)
  const addLineupEntry = useMapAgentNotesStore((s) => s.addLineupEntry)
  const updateLineupEntry = useMapAgentNotesStore((s) => s.updateLineupEntry)
  const removeLineupEntry = useMapAgentNotesStore((s) => s.removeLineupEntry)

  const [pickAgent, setPickAgent] = useState('')
  const [addHint, setAddHint] = useState<string | null>(null)
  const [apiAgents, setApiAgents] = useState<string[]>([])
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>('loading')
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null)
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null)
  /** 为 true 时表示正在「新建 lineup」，未选中已有条目 */
  const [newLineupIntent, setNewLineupIntent] = useState(false)
  const [form, setForm] = useState<FormState>(() => emptyForm())
  const [formError, setFormError] = useState<string | null>(null)
  /** 编辑已有 lineup 时，详情内浮层是否打开 */
  const [entryEditOpen, setEntryEditOpen] = useState(false)
  const [starDraftColor, setStarDraftColor] = useState<LineupStarColor>('red')
  const [starDraftPinSize, setStarDraftPinSize] = useState<LineupPinSize>('m')

  const [mapLayout, setMapLayout] = useState<MapLineupLayout | null>(null)
  const [minimapLoading, setMinimapLoading] = useState(false)
  const [minimapError, setMinimapError] = useState<string | null>(null)

  /** 从特工 pill 上点叉时，待确认删除的 sheet */
  const [sheetPendingDelete, setSheetPendingDelete] = useState<{
    sheetId: string
    agent: string
  } | null>(null)

  const sheets = selectedMap ? (sheetsByMap[selectedMap] ?? []) : []
  const sortedSheets = useMemo(
    () => [...sheets].sort((a, b) => a.agent.localeCompare(b.agent)),
    [sheets],
  )

  const activeSheet = useMemo(
    () => sortedSheets.find((s) => s.id === selectedSheetId) ?? null,
    [sortedSheets, selectedSheetId],
  )

  const selectedEntry = useMemo(() => {
    if (!activeSheet || !selectedEntryId) return null
    return activeSheet.entries.find((e) => e.id === selectedEntryId) ?? null
  }, [activeSheet, selectedEntryId])

  const resetForm = useCallback(() => {
    setForm(emptyForm())
    setSelectedEntryId(null)
    setNewLineupIntent(false)
    setFormError(null)
    setEntryEditOpen(false)
    setStarDraftColor('red')
    setStarDraftPinSize('m')
  }, [])

  useEffect(() => {
    if (!selectedMap) {
      setMapLayout(null)
      setMinimapLoading(false)
      setMinimapError(null)
      return
    }
    const ac = new AbortController()
    setMinimapError(null)
    setMapLayout(null)
    setMinimapLoading(true)
    fetchMapLineupLayoutForDisplayName(selectedMap, ac.signal)
      .then((layout) => {
        if (ac.signal.aborted) return
        setMapLayout(layout)
        setMinimapLoading(false)
        if (!layout.minimapUrl) {
          setMinimapError(`valorant-api 中无地图「${selectedMap}」或未返回小地图 URL。`)
        }
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted) return
        setMapLayout(null)
        setMinimapLoading(false)
        setMinimapError(e instanceof Error ? e.message : String(e))
      })
    return () => ac.abort()
  }, [selectedMap])

  useEffect(() => {
    const ac = new AbortController()
    let cancelled = false
    setCatalogStatus('loading')
    setCatalogError(null)

    fetchPlayableAgentDisplayNames(ac.signal)
      .then((names) => {
        if (cancelled) return
        setApiAgents(names)
        setCatalogStatus('ready')
      })
      .catch((e: unknown) => {
        if (cancelled) return
        if (e instanceof DOMException && e.name === 'AbortError') return
        setApiAgents([])
        setCatalogStatus('error')
        setCatalogError(e instanceof Error ? e.message : String(e))
      })

    return () => {
      cancelled = true
      ac.abort()
    }
  }, [])

  const availableAgents = useMemo(() => {
    const taken = new Set(sheets.map((s) => s.agent))
    return apiAgents.filter((a) => !taken.has(a))
  }, [apiAgents, sheets])

  useEffect(() => {
    setAddHint(null)
    setPickAgent('')
    setSelectedSheetId(null)
    resetForm()
  }, [selectedMap, resetForm])

  useEffect(() => {
    if (pickAgent && !availableAgents.includes(pickAgent)) {
      setPickAgent(availableAgents[0] ?? '')
    }
  }, [availableAgents, pickAgent])

  useEffect(() => {
    if (sortedSheets.length === 0) {
      if (selectedSheetId !== null) {
        setSelectedSheetId(null)
        resetForm()
      }
      return
    }
    if (!selectedSheetId || !sortedSheets.some((s) => s.id === selectedSheetId)) {
      setSelectedSheetId(sortedSheets[0].id)
      resetForm()
    }
  }, [sortedSheets, selectedSheetId, resetForm])

  useEffect(() => {
    if (!activeSheet || !selectedEntryId) return
    if (!activeSheet.entries.some((e) => e.id === selectedEntryId)) {
      resetForm()
    }
  }, [activeSheet, selectedEntryId, resetForm])

  useEffect(() => {
    if (!sheetPendingDelete && !entryEditOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (sheetPendingDelete) setSheetPendingDelete(null)
      if (entryEditOpen) setEntryEditOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sheetPendingDelete, entryEditOpen])

  const handleAddAgent = () => {
    if (!selectedMap) return
    if (!pickAgent) {
      setAddHint('请从下拉框选择一名特工。')
      return
    }
    const sheetId = addSheet(selectedMap, pickAgent)
    if (!sheetId) {
      setAddHint('该特工已在本图添加过。')
      return
    }
    setAddHint(null)
    setPickAgent(availableAgents.filter((a) => a !== pickAgent)[0] ?? '')
    setSelectedSheetId(sheetId)
    resetForm()
  }

  const handleSelectSheet = (id: string) => {
    setSelectedSheetId(id)
    resetForm()
  }

  const handleSelectSavedEntry = (entry: MapAgentLineupEntry) => {
    setNewLineupIntent(false)
    setSelectedEntryId(entry.id)
    setEntryEditOpen(false)
    setFormError(null)
  }

  const beginEditEntry = () => {
    if (!selectedEntry) return
    setForm({
      name: selectedEntry.name,
      site: selectedEntry.site,
      side: selectedEntry.side,
      positionPin: selectedEntry.positionPin,
      aim: selectedEntry.aim,
      aimImageFile: selectedEntry.aimImageFile,
    })
    setStarDraftColor(selectedEntry.positionPin?.color ?? 'red')
    setStarDraftPinSize(selectedEntry.positionPin?.size ?? 'm')
    setFormError(null)
    setEntryEditOpen(true)
  }

  const handleNewLineup = () => {
    setSelectedEntryId(null)
    setForm(emptyForm())
    setStarDraftColor('red')
    setStarDraftPinSize('m')
    setFormError(null)
    setNewLineupIntent(true)
    setEntryEditOpen(false)
  }

  const handleSubmitForm = () => {
    if (!selectedMap || !activeSheet) return
    const name = form.name.trim()
    if (!name) {
      setFormError('请填写 lineup 名称。')
      return
    }
    setFormError(null)
    if (selectedEntryId) {
      updateLineupEntry(selectedMap, activeSheet.id, selectedEntryId, {
        name,
        site: form.site,
        side: form.side,
        positionPin: form.positionPin,
        aim: form.aim,
        aimImageFile: form.aimImageFile,
      })
      setEntryEditOpen(false)
    } else {
      addLineupEntry(selectedMap, activeSheet.id, {
        name,
        site: form.site,
        side: form.side,
        positionPin: form.positionPin,
        aim: form.aim,
        aimImageFile: form.aimImageFile,
      })
      resetForm()
      setNewLineupIntent(false)
    }
  }

  const handleDeleteEntry = () => {
    if (!selectedMap || !activeSheet || !selectedEntryId || !selectedEntry) return
    void deleteStoredAimImagesForEntries([selectedEntry]).then(() => {
      removeLineupEntry(selectedMap, activeSheet.id, selectedEntryId)
      resetForm()
      setNewLineupIntent(false)
    })
  }

  const handleRemoveAgentFromMap = () => {
    if (!selectedMap || !activeSheet) return
    void deleteStoredAimImagesForEntries(activeSheet.entries).then(() => {
      removeSheet(selectedMap, activeSheet.id)
      setSelectedSheetId(null)
      resetForm()
    })
  }

  const confirmRemoveSheet = () => {
    if (!selectedMap || !sheetPendingDelete) return
    const sheet = sheets.find((s) => s.id === sheetPendingDelete.sheetId)
    void deleteStoredAimImagesForEntries(sheet?.entries ?? []).then(() => {
      removeSheet(selectedMap, sheetPendingDelete.sheetId)
      setSheetPendingDelete(null)
    })
  }

  const selectDisabled =
    catalogStatus === 'loading' || catalogStatus === 'error' || availableAgents.length === 0

  const minimapSrc = selectedMap ? (mapLayout?.minimapUrl ?? null) : null
  const minimapSpawnRaw = selectedMap ? (mapLayout?.spawnRaw ?? null) : null

  if (!selectedMap) {
    return (
      <div className="rounded-xl border border-valorant-border/80 bg-black/20 px-4 py-3 text-sm text-valorant-muted">
        <p className="text-xs uppercase tracking-wider text-valorant-muted">地图英雄笔记</p>
        <p className="mt-2 text-slate-300">请先在左侧选择地图，再为本地图添加特工并记录 lineup。</p>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-valorant-border bg-black/25 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-valorant-muted">地图英雄笔记</p>
          <p className="mt-0.5 text-slate-200">
            「{selectedMap}」— 先添加特工并点选特工；再点 lineup 名称查看详情，或点「新建 lineup」。
          </p>
        </div>
      </div>

      {catalogStatus === 'loading' && (
        <p className="mt-2 text-xs text-valorant-muted">正在加载 valorant-api 特工列表…</p>
      )}
      {catalogStatus === 'error' && (
        <p className="mt-2 text-xs text-red-300/90">
          无法加载特工列表（{catalogError ?? '未知错误'}）。请检查网络后刷新页面。
        </p>
      )}

      {catalogStatus === 'ready' && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-b border-valorant-border/60 pb-3">
          <label className="flex min-w-[10rem] flex-1 flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-valorant-muted">
              添加特工
            </span>
            <select
              value={pickAgent}
              onChange={(e) => {
                setPickAgent(e.target.value)
                setAddHint(null)
              }}
              disabled={selectDisabled}
              className="rounded-lg border border-valorant-border bg-black/40 px-3 py-2 text-sm text-slate-100 outline-none focus:border-valorant-accent disabled:opacity-50"
            >
              {availableAgents.length === 0 ? (
                <option value="">已全部添加</option>
              ) : (
                <>
                  <option value="">选择 valorant-api 特工…</option>
                  {availableAgents.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </>
              )}
            </select>
          </label>
          <button
            type="button"
            onClick={handleAddAgent}
            disabled={selectDisabled}
            className="rounded-lg bg-valorant-accent px-4 py-2 text-sm font-semibold text-white shadow-valorant transition hover:brightness-110 disabled:opacity-50"
          >
            添加到本图
          </button>
        </div>
      )}

      {addHint && <p className="mt-2 text-xs text-amber-200/90">{addHint}</p>}

      {sortedSheets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2.5 pt-0.5">
          {sortedSheets.map((s) => {
            const active = s.id === selectedSheetId
            return (
              <div key={s.id} className="group relative inline-flex pr-1.5 pt-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectSheet(s.id)}
                  className={[
                    'inline-flex min-h-9 items-center justify-center rounded-full px-4 py-2 text-sm font-medium transition',
                    active
                      ? 'bg-valorant-accent text-white shadow-valorant'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10',
                  ].join(' ')}
                >
                  {s.agent}
                </button>
                <button
                  type="button"
                  aria-label={`从本地图移除 ${s.agent}`}
                  title="移除此特工"
                  onClick={(e) => {
                    e.stopPropagation()
                    setSheetPendingDelete({ sheetId: s.id, agent: s.agent })
                  }}
                  className={[
                    'absolute right-0 top-0 z-10 flex size-[1.125rem] items-center justify-center rounded-full sm:size-5',
                    'translate-x-1/2 -translate-y-1/2',
                    'border border-white/30 bg-zinc-900/95 text-[10px] font-bold leading-none text-slate-200 shadow-md ring-1 ring-black/40',
                    'transition-[opacity,colors,border-color,box-shadow] duration-150',
                    'hover:border-red-400/55 hover:bg-red-950 hover:text-red-50',
                    'opacity-0 pointer-events-none group-hover:pointer-events-auto group-hover:opacity-100',
                    'focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valorant-accent',
                  ].join(' ')}
                >
                  ×
                </button>
              </div>
            )
          })}
        </div>
      )}

      {sheetPendingDelete && selectedMap && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="map-agent-delete-title"
          onClick={() => setSheetPendingDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-valorant-border bg-valorant-panel/95 p-5 shadow-2xl ring-1 ring-white/5"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="map-agent-delete-title" className="text-sm font-semibold text-white">
              确认移除此特工？
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              将从地图「<span className="text-valorant-glow">{selectedMap}</span>」移除「
              <span className="font-medium text-white">{sheetPendingDelete.agent}</span>
              」。该特工在本图的所有 lineup 笔记将一并删除，且无法恢复。
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setSheetPendingDelete(null)}
                className="rounded-lg border border-valorant-border px-4 py-2 text-sm text-slate-200 hover:bg-white/5"
              >
                取消
              </button>
              <button
                type="button"
                onClick={confirmRemoveSheet}
                className="rounded-lg bg-red-600/90 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      )}

      {entryEditOpen && selectedEntry && selectedMap && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lineup-edit-title"
          onClick={() => setEntryEditOpen(false)}
        >
          <div
            className="flex max-h-[min(90vh,40rem)] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-valorant-border bg-valorant-panel/98 shadow-2xl ring-1 ring-white/5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 border-b border-valorant-border/60 px-4 py-3">
              <p id="lineup-edit-title" className="text-xs font-semibold uppercase tracking-wide text-valorant-muted">
                编辑 lineup
              </p>
              <p className="mt-0.5 truncate text-sm font-semibold text-white">{selectedEntry.name}</p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              <LineupFormFields
                form={form}
                setForm={setForm}
                starDraftColor={starDraftColor}
                setStarDraftColor={setStarDraftColor}
                starDraftPinSize={starDraftPinSize}
                setStarDraftPinSize={setStarDraftPinSize}
                minimapSrc={minimapSrc}
                spawnRaw={minimapSpawnRaw}
                lineupSide={form.side}
                minimapLoading={minimapLoading}
              />
              {formError ? <p className="mt-2 text-xs text-red-300/90">{formError}</p> : null}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 border-t border-valorant-border/60 px-4 py-3">
              <button
                type="button"
                onClick={handleSubmitForm}
                className="rounded-lg bg-valorant-accent px-4 py-2 text-sm font-semibold text-white shadow-valorant hover:brightness-110"
              >
                保存修改
              </button>
              <button
                type="button"
                onClick={() => setEntryEditOpen(false)}
                className="rounded-lg border border-valorant-border px-4 py-2 text-sm text-slate-200 hover:bg-white/5"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleDeleteEntry}
                className="rounded-lg border border-red-500/50 px-4 py-2 text-sm text-red-200 hover:bg-red-950/40"
              >
                删除本条
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSheet && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-valorant-border/50 pb-3">
            <span className="mr-1 text-[11px] uppercase tracking-wide text-valorant-muted">Lineups</span>
            {activeSheet.entries.length === 0 ? (
              <span className="rounded-full border border-dashed border-slate-600 px-4 py-2 text-sm text-slate-500">
                None
              </span>
            ) : (
              activeSheet.entries.map((entry) => {
                const active = entry.id === selectedEntryId && !newLineupIntent
                return (
                  <button
                    key={entry.id}
                    type="button"
                    title={entry.name}
                    onClick={() => handleSelectSavedEntry(entry)}
                    className={[
                      'max-w-[14rem] truncate rounded-full px-4 py-2 text-sm font-medium transition',
                      active
                        ? 'bg-valorant-accent text-white shadow-valorant'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10',
                    ].join(' ')}
                  >
                    {entry.name}
                  </button>
                )
              })
            )}
            <button
              type="button"
              onClick={handleNewLineup}
              className="rounded-full border border-dashed border-valorant-accent/50 px-4 py-2 text-sm font-medium text-valorant-glow transition hover:border-valorant-accent hover:bg-valorant-accent/10"
            >
              + 新建 lineup
            </button>
          </div>

          <div className="mt-4 min-h-[120px]">
            {!selectedEntryId && !newLineupIntent && (
              <p className="rounded-xl border border-dashed border-valorant-border/60 bg-black/20 py-10 text-center text-sm text-valorant-muted">
                请点击上方 lineup 名称查看详情，或点「新建 lineup」。
              </p>
            )}

            {selectedEntryId && selectedEntry && (
              <div className="mb-4 rounded-xl border border-valorant-border/80 bg-black/35 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-valorant-muted">详情</p>
                    <h3 className="mt-1 font-display text-xl font-semibold text-white">{selectedEntry.name}</h3>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={beginEditEntry}
                      className="rounded-md border border-valorant-accent/50 bg-valorant-accent/10 px-3 py-1.5 text-[11px] font-semibold text-valorant-glow hover:bg-valorant-accent/20"
                    >
                      编辑
                    </button>
                  </div>
                </div>

                <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                  <div className="rounded-lg border border-white/5 bg-black/25 p-3">
                    <dt className="text-[11px] uppercase tracking-wide text-valorant-muted">区域</dt>
                    <dd className="mt-1 text-lg font-medium text-valorant-glow">{selectedEntry.site} 区</dd>
                  </div>
                  <div className="rounded-lg border border-white/5 bg-black/25 p-3">
                    <dt className="text-[11px] uppercase tracking-wide text-valorant-muted">进攻 / 防守</dt>
                    <dd className="mt-1 text-lg font-medium text-white">{sideLabel(selectedEntry.side)}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="rounded-lg border border-white/5 bg-black/25 p-3">
                      <dt className="text-[11px] uppercase tracking-wide text-valorant-muted">站位</dt>
                      <dd className="mt-2">
                        {minimapLoading ? (
                          <p className="rounded-md border border-dashed border-white/15 bg-black/30 px-3 py-6 text-center text-xs text-valorant-muted">
                            正在加载小地图…
                          </p>
                        ) : (
                          <MinimapPinPreview
                            src={minimapSrc}
                            pin={selectedEntry.positionPin}
                            lineupSide={selectedEntry.side}
                            spawnRaw={minimapSpawnRaw}
                            className="max-w-md"
                          />
                        )}
                        {!selectedEntry.positionPin && selectedEntry.positionLegacy ? (
                          <p className="mt-2 whitespace-pre-wrap text-xs text-slate-400">
                            旧版文字：{selectedEntry.positionLegacy}
                          </p>
                        ) : !selectedEntry.positionPin ? (
                          <p className="mt-2 text-xs text-valorant-muted">未标记站位</p>
                        ) : null}
                      </dd>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="rounded-lg border border-white/5 bg-black/25 p-3">
                      <dt className="text-[11px] uppercase tracking-wide text-valorant-muted">瞄准哪里</dt>
                      <dd className="mt-2">
                        <LineupAimReadonly aim={selectedEntry.aim} aimImageFile={selectedEntry.aimImageFile} />
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>
            )}

            {minimapError ? (
              <p className="mb-2 text-xs text-amber-200/85">小地图加载失败：{minimapError}</p>
            ) : null}

            {newLineupIntent && (
              <div className="flex min-h-0 flex-col rounded-xl border border-valorant-border/80 bg-black/30">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-valorant-border/60 px-3 py-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-valorant-muted">新建 lineup</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleNewLineup}
                      className="rounded-md border border-valorant-border px-2 py-1 text-[11px] text-slate-300 hover:bg-white/5"
                    >
                      清空表单
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveAgentFromMap}
                      className="rounded-md border border-red-500/40 px-2 py-1 text-[11px] text-red-200/90 hover:bg-red-950/30"
                    >
                      移除此特工
                    </button>
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
                  <LineupFormFields
                    form={form}
                    setForm={setForm}
                    starDraftColor={starDraftColor}
                    setStarDraftColor={setStarDraftColor}
                    starDraftPinSize={starDraftPinSize}
                    setStarDraftPinSize={setStarDraftPinSize}
                    minimapSrc={minimapSrc}
                    spawnRaw={minimapSpawnRaw}
                    lineupSide={form.side}
                    minimapLoading={minimapLoading}
                  />

                  {formError && <p className="text-xs text-red-300/90">{formError}</p>}

                  <div className="mt-auto flex flex-wrap gap-2 border-t border-valorant-border/40 pt-3">
                    <button
                      type="button"
                      onClick={handleSubmitForm}
                      className="rounded-lg bg-valorant-accent px-4 py-2 text-sm font-semibold text-white shadow-valorant hover:brightness-110"
                    >
                      添加 lineup
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {sortedSheets.length === 0 && catalogStatus === 'ready' && (
        <p className="mt-3 text-xs text-valorant-muted">尚未添加特工。请用上方下拉选择并「添加到本图」。</p>
      )}
    </div>
  )
}
