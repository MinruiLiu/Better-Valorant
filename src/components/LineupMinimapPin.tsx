import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'

import { spawnAlignExtraDeg, type MapSpawnRawPair } from '@/lib/valorantApiMaps'
import type { MapAgentLineupSide, LineupPinSize, LineupPositionPin, LineupStarColor } from '@/types/mapAgentNotes'

export const LINEUP_STAR_COLORS: readonly LineupStarColor[] = ['red', 'black', 'blue', 'green', 'yellow']

export const LINEUP_PIN_SIZES: readonly LineupPinSize[] = ['s', 'm', 'l']

const STAR_FILL: Record<LineupStarColor, string> = {
  red: '#ef4444',
  black: '#0a0a0a',
  blue: '#3b82f6',
  green: '#22c55e',
  yellow: '#eab308',
}

const STAR_WRAP_BY_SIZE: Record<LineupPinSize, string> = {
  s: 'w-[5%] min-w-[10px] max-w-[18px]',
  m: 'w-[8%] min-w-[14px] max-w-[28px]',
  l: 'w-[11%] min-w-[18px] max-w-[38px]',
}

function starWrapClass(size?: LineupPinSize): string {
  const key = size ?? 'm'
  return `pointer-events-none absolute z-[25] ${STAR_WRAP_BY_SIZE[key]} -translate-x-1/2 -translate-y-1/2`
}

function starPolygonPoints(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`)
  }
  return pts.join(' ')
}

function StarGlyph({ color, className }: { color: LineupStarColor; className?: string }) {
  const fill = STAR_FILL[color]
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <polygon
        points={starPolygonPoints(12, 12, 5, 2)}
        fill={fill}
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="0.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0
  return Math.min(1, Math.max(0, n))
}

function clientToNorm(
  clientX: number,
  clientY: number,
  mapLayer: HTMLDivElement,
  totalRotateDeg: number,
): { nx: number; ny: number } {
  const w = mapLayer.offsetWidth
  const h = mapLayer.offsetHeight
  if (w <= 0 || h <= 0) return { nx: 0, ny: 0 }
  const rect = mapLayer.getBoundingClientRect()
  const cx = (rect.left + rect.right) / 2
  const cy = (rect.top + rect.bottom) / 2
  const dx = clientX - cx
  const dy = clientY - cy
  const rad = (-totalRotateDeg * Math.PI) / 180
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad)
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad)
  return {
    nx: clamp01((lx + w / 2) / w),
    ny: clamp01((ly + h / 2) / h),
  }
}

function pinHasDirection(p: LineupPositionPin): boolean {
  return typeof p.dirNx === 'number' && typeof p.dirNy === 'number' && !Number.isNaN(p.dirNx) && !Number.isNaN(p.dirNy)
}

/** 归一化坐标 0–1 平面内的方向箭头（与星标同一坐标系） */
function ViewDirectionArrow({
  x0,
  y0,
  x1,
  y1,
  color,
  preview,
}: {
  x0: number
  y0: number
  x1: number
  y1: number
  color: LineupStarColor
  preview: boolean
}) {
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.hypot(dx, dy)
  if (len < 0.0035) return null
  const ux = dx / len
  const uy = dy / len
  const headLen = 0.022
  const headHalf = 0.009
  const bx = x1 - ux * headLen
  const by = y1 - uy * headLen
  const px = -uy * headHalf
  const py = ux * headHalf
  const arrowPts = `${x1},${y1} ${bx + px},${by + py} ${bx - px},${by - py}`
  const stroke = STAR_FILL[color]
  const opacity = preview ? 0.42 : 0.9
  const strokeW = 0.007
  /** round cap 外扩；capPad 不超过箭头深度，避免短线条时终点越过星标 */
  const capPad = Math.min(Math.max(strokeW * 0.7, 0.0025), headLen * 0.88)
  const lx = bx - ux * capPad
  const ly = by - uy * capPad
  return (
    <svg
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 z-[12] h-full w-full overflow-visible"
      aria-hidden
    >
      <line
        x1={x0}
        y1={y0}
        x2={lx}
        y2={ly}
        stroke={stroke}
        strokeOpacity={opacity}
        strokeWidth={strokeW}
        strokeLinecap="round"
      />
      <polygon
        points={arrowPts}
        fill={stroke}
        fillOpacity={opacity}
        stroke="rgba(255,255,255,0.35)"
        strokeWidth={0.0012}
        strokeLinejoin="round"
      />
    </svg>
  )
}

const EDGE_SHADOW = '0 0 4px #000,0 1px 3px #000'

function SpawnEdgeLabels({
  lineupSide,
  show,
}: {
  lineupSide: MapAgentLineupSide
  show: boolean
}) {
  if (!show) return null
  const top = lineupSide === 'attack' ? '守方出生' : '攻方出生'
  const bottom = lineupSide === 'attack' ? '攻方出生' : '守方出生'
  return (
    <>
      <div
        className="pointer-events-none absolute inset-x-0 top-1 z-20 text-center text-[10px] font-semibold uppercase tracking-wide text-white/95"
        style={{ textShadow: EDGE_SHADOW }}
      >
        {top}
      </div>
      <div
        className="pointer-events-none absolute inset-x-0 bottom-1 z-20 text-center text-[10px] font-semibold uppercase tracking-wide text-white/95"
        style={{ textShadow: EDGE_SHADOW }}
      >
        {bottom}
      </div>
    </>
  )
}

type MinimapRotatedMapBodyProps = {
  src: string
  alt: string
  lineupSide: MapAgentLineupSide
  showSpawnLabels: boolean
  totalRotateDeg: number
  mapLayerRef: RefObject<HTMLDivElement | null>
  children?: ReactNode
}

function MinimapRotatedMapBody({
  src,
  alt,
  lineupSide,
  showSpawnLabels,
  totalRotateDeg,
  mapLayerRef,
  children,
}: MinimapRotatedMapBodyProps) {
  const [aspectWh, setAspectWh] = useState<number | null>(null)

  return (
    <div
      className="relative w-full overflow-hidden"
      style={aspectWh != null && aspectWh > 0 ? { aspectRatio: aspectWh } : { minHeight: '8rem' }}
    >
      <SpawnEdgeLabels lineupSide={lineupSide} show={showSpawnLabels} />
      <div
        ref={mapLayerRef}
        className="absolute inset-0 origin-center will-change-transform"
        style={{ transform: `rotate(${totalRotateDeg}deg)` }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="pointer-events-none absolute inset-0 m-auto h-full w-full max-h-full max-w-full object-contain select-none"
          onLoad={(e) => {
            const el = e.currentTarget
            const nw = el.naturalWidth
            const nh = el.naturalHeight
            if (nw > 0 && nh > 0) setAspectWh(nw / nh)
          }}
        />
        {children}
      </div>
    </div>
  )
}

function useMinimapTotalRotateDeg(lineupSide: MapAgentLineupSide, spawnRaw: MapSpawnRawPair | null): number {
  return useMemo(
    () => 90 + (spawnRaw ? spawnAlignExtraDeg(lineupSide, spawnRaw) : 0),
    [lineupSide, spawnRaw],
  )
}

type MinimapPinPreviewProps = {
  src: string | null
  pin: LineupPositionPin | null
  lineupSide: MapAgentLineupSide
  spawnRaw: MapSpawnRawPair | null
  alt?: string
  className?: string
}

export function MinimapPinPreview({
  src,
  pin,
  lineupSide,
  spawnRaw,
  alt = '站位小地图',
  className,
}: MinimapPinPreviewProps) {
  const mapLayerRef = useRef<HTMLDivElement>(null)
  const totalRotateDeg = useMinimapTotalRotateDeg(lineupSide, spawnRaw)

  if (!src) {
    return (
      <p className="rounded-md border border-dashed border-white/15 bg-black/30 px-3 py-6 text-center text-xs text-valorant-muted">
        未找到该地图的小地图资源（valorant-api）。
      </p>
    )
  }
  return (
    <div className={['relative overflow-hidden rounded-lg border border-white/10 bg-black/40', className ?? ''].join(' ')}>
      <MinimapRotatedMapBody
        src={src}
        alt={alt}
        lineupSide={lineupSide}
        showSpawnLabels={spawnRaw != null}
        totalRotateDeg={totalRotateDeg}
        mapLayerRef={mapLayerRef}
      >
        {pin && pinHasDirection(pin) ? (
          <ViewDirectionArrow
            x0={pin.nx}
            y0={pin.ny}
            x1={pin.dirNx!}
            y1={pin.dirNy!}
            color={pin.color}
            preview={false}
          />
        ) : null}
        {pin ? (
          <div className={starWrapClass(pin.size)} style={{ left: `${pin.nx * 100}%`, top: `${pin.ny * 100}%` }}>
            <StarGlyph color={pin.color} className="h-full w-full drop-shadow-md" />
          </div>
        ) : null}
      </MinimapRotatedMapBody>
    </div>
  )
}

type PlacementDraft = {
  star: { nx: number; ny: number }
  previewTip: { nx: number; ny: number }
}

type MinimapPinEditorProps = {
  src: string | null
  pin: LineupPositionPin | null
  lineupSide: MapAgentLineupSide
  spawnRaw: MapSpawnRawPair | null
  draftColor: LineupStarColor
  onDraftColorChange: (c: LineupStarColor) => void
  draftPinSize: LineupPinSize
  onDraftPinSizeChange: (s: LineupPinSize) => void
  onPinChange: (next: LineupPositionPin | null) => void
}

const PIN_SIZE_LABEL: Record<LineupPinSize, string> = { s: '小', m: '中', l: '大' }

export function MinimapPinEditor({
  src,
  pin,
  lineupSide,
  spawnRaw,
  draftColor,
  onDraftColorChange,
  draftPinSize,
  onDraftPinSizeChange,
  onPinChange,
}: MinimapPinEditorProps) {
  const mapLayerRef = useRef<HTMLDivElement>(null)
  const totalRotateDeg = useMinimapTotalRotateDeg(lineupSide, spawnRaw)
  const [draft, setDraft] = useState<PlacementDraft | null>(null)

  useEffect(() => {
    if (!pin) setDraft(null)
  }, [pin])

  const updatePreviewFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const mid = mapLayerRef.current
      if (!mid) return
      const tip = clientToNorm(clientX, clientY, mid, totalRotateDeg)
      setDraft((d) => (d ? { ...d, previewTip: tip } : null))
    },
    [totalRotateDeg],
  )

  const placeAtClient = useCallback(
    (clientX: number, clientY: number) => {
      const mid = mapLayerRef.current
      if (!mid) return
      const p = clientToNorm(clientX, clientY, mid, totalRotateDeg)

      if (draft) {
        onPinChange({
          nx: draft.star.nx,
          ny: draft.star.ny,
          color: draftColor,
          size: draftPinSize,
          dirNx: p.nx,
          dirNy: p.ny,
        })
        setDraft(null)
        return
      }

      if (pin && !pinHasDirection(pin)) {
        onPinChange({ ...pin, dirNx: p.nx, dirNy: p.ny })
        return
      }

      setDraft({ star: p, previewTip: p })
    },
    [draft, draftColor, draftPinSize, onPinChange, pin, totalRotateDeg],
  )

  const pickColor = useCallback(
    (c: LineupStarColor) => {
      onDraftColorChange(c)
      if (draft) return
      if (pin) onPinChange({ ...pin, color: c })
    },
    [draft, onDraftColorChange, onPinChange, pin],
  )

  const pickSize = useCallback(
    (s: LineupPinSize) => {
      onDraftPinSizeChange(s)
      if (draft) return
      if (pin) onPinChange({ ...pin, size: s })
    },
    [draft, onDraftPinSizeChange, onPinChange, pin],
  )

  if (!src) {
    return <p className="text-xs text-amber-200/90">当前地图没有可用的小地图，无法标点。</p>
  }

  const showDraftArrow = Boolean(draft)
  const displayStar = draft ? draft.star : pin ? { nx: pin.nx, ny: pin.ny } : null
  const displayStarSize = draft ? draftPinSize : pin?.size
  const displayStarColor = draft ? draftColor : pin?.color ?? draftColor

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-valorant-muted">星标颜色</span>
        <div className="flex flex-wrap gap-1.5">
          {LINEUP_STAR_COLORS.map((c) => {
            const active = draftColor === c
            return (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => pickColor(c)}
                className={[
                  'flex size-8 items-center justify-center rounded-md border transition',
                  active ? 'border-valorant-glow ring-1 ring-valorant-glow/50' : 'border-white/15 hover:border-white/30',
                ].join(' ')}
              >
                <StarGlyph color={c} className="size-5" />
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-valorant-muted">星标大小</span>
        <div className="flex flex-wrap gap-1">
          {LINEUP_PIN_SIZES.map((s) => {
            const active = draftPinSize === s
            return (
              <button
                key={s}
                type="button"
                onClick={() => pickSize(s)}
                className={[
                  'rounded-md border px-2.5 py-1 text-[11px] font-medium transition',
                  active ? 'border-valorant-glow bg-valorant-glow/15 text-valorant-glow' : 'border-white/15 text-slate-300 hover:border-white/30',
                ].join(' ')}
              >
                {PIN_SIZE_LABEL[s]}
              </button>
            )
          })}
        </div>
      </div>
      <p className="text-[11px] leading-snug text-valorant-muted">
        第一次点击放置星标（起点）；移动鼠标可预览半透明箭头；第二次点击确定箭头顶点（看向）。已有完整标点时再点地图会重新放置。旧数据仅星标时，再点一次地图即可补方向。
      </p>
      <div
        role="presentation"
        className="relative cursor-crosshair overflow-hidden rounded-lg border border-valorant-accent/30 bg-black/50"
        onPointerMove={(e) => {
          if (!draft) return
          updatePreviewFromClient(e.clientX, e.clientY)
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && draft) {
            updatePreviewFromClient(e.clientX, e.clientY)
          }
        }}
        onClick={(e) => {
          e.preventDefault()
          placeAtClient(e.clientX, e.clientY)
        }}
        onTouchEnd={(e) => {
          e.preventDefault()
          const t = e.changedTouches[0]
          if (t) placeAtClient(t.clientX, t.clientY)
        }}
      >
        <button
          type="button"
          disabled={!pin && !draft}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setDraft(null)
            onPinChange(null)
          }}
          className={[
            'absolute right-2 top-2 z-30 rounded-md border px-2 py-1 text-[10px] font-semibold transition',
            pin || draft
              ? 'border-white/25 bg-black/70 text-slate-100 hover:border-valorant-accent/50 hover:bg-black/85'
              : 'cursor-not-allowed border-white/10 bg-black/40 text-slate-600',
          ].join(' ')}
        >
          清除标点
        </button>
        <MinimapRotatedMapBody
          src={src}
          alt=""
          lineupSide={lineupSide}
          showSpawnLabels={spawnRaw != null}
          totalRotateDeg={totalRotateDeg}
          mapLayerRef={mapLayerRef}
        >
          {showDraftArrow && draft ? (
            <ViewDirectionArrow
              x0={draft.star.nx}
              y0={draft.star.ny}
              x1={draft.previewTip.nx}
              y1={draft.previewTip.ny}
              color={draftColor}
              preview
            />
          ) : pin && pinHasDirection(pin) ? (
            <ViewDirectionArrow
              x0={pin.nx}
              y0={pin.ny}
              x1={pin.dirNx!}
              y1={pin.dirNy!}
              color={pin.color}
              preview={false}
            />
          ) : null}
          {displayStar && displayStarColor ? (
            <div
              className={starWrapClass(displayStarSize)}
              style={{ left: `${displayStar.nx * 100}%`, top: `${displayStar.ny * 100}%` }}
            >
              <StarGlyph color={displayStarColor} className="h-full w-full drop-shadow-md" />
            </div>
          ) : null}
        </MinimapRotatedMapBody>
      </div>
    </div>
  )
}
