const MAPS_LIST_ENDPOINT = 'https://valorant-api.com/v1/maps' as const

function mapByUuidEndpoint(mapUuid: string): string {
  const id = encodeURIComponent(mapUuid.toLowerCase())
  return `https://valorant-api.com/v1/maps/${id}`
}

type MapListRow = {
  uuid?: string
  displayName?: string
}

let displayNameToUuidPromise: Promise<Map<string, string>> | null = null

/** 列表接口仅用于 displayName → uuid */
export async function getMapDisplayNameToUuidIndex(signal?: AbortSignal): Promise<Map<string, string>> {
  if (!displayNameToUuidPromise) {
    displayNameToUuidPromise = (async () => {
      const res = await fetch(MAPS_LIST_ENDPOINT, { signal })
      if (!res.ok) throw new Error(`valorant-api GET /v1/maps: HTTP ${res.status}`)
      const j: unknown = await res.json()
      const data = (j as { data?: MapListRow[] }).data
      if (!Array.isArray(data)) throw new Error('valorant-api maps: missing data array')
      const out = new Map<string, string>()
      for (const row of data) {
        const name = row?.displayName
        const uuid = row?.uuid
        if (name && uuid) out.set(name, uuid.toLowerCase())
      }
      return out
    })().catch((e) => {
      displayNameToUuidPromise = null
      throw e
    })
  }
  return displayNameToUuidPromise
}

/** valorant-api 线性投影（与 displayIcon 同一套 multiplier/scalar） */
export type MapSpawnRawPair = {
  attacker: { rx: number; ry: number }
  defender: { rx: number; ry: number }
}

export type MapLineupLayout = {
  minimapUrl: string | null
  /** 攻守出生点 callout 的线性坐标；缺数据时为 null */
  spawnRaw: MapSpawnRawPair | null
}

type ApiCallout = {
  regionName?: string
  superRegionName?: string
  location?: { x?: number; y?: number }
}

type MapTransform = {
  xMultiplier: number
  yMultiplier: number
  xScalarToAdd: number
  yScalarToAdd: number
}

function worldToMinimapRaw(wx: number, wy: number, t: MapTransform): { rx: number; ry: number } {
  return {
    rx: wx * t.xMultiplier + t.xScalarToAdd,
    ry: wy * t.yMultiplier + t.yScalarToAdd,
  }
}

function isSpawnCallout(c: ApiCallout): boolean {
  return (c.regionName ?? '').trim().toLowerCase() === 'spawn'
}

function superIsAttacker(c: ApiCallout): boolean {
  return (c.superRegionName ?? '').toLowerCase().includes('attacker')
}

function superIsDefender(c: ApiCallout): boolean {
  return (c.superRegionName ?? '').toLowerCase().includes('defender')
}

/**
 * 使「当前 lineup 一侧」的出生点大致朝向屏幕下方：在已有顺时针 90° 底图旋转之上再叠加的转角（度）。
 * 结果会**四舍五入到最近的 90°**，保证小地图轴对齐、不轻微歪斜。
 * 依赖 callouts 里 Attacker Side / Defender Side 的 Spawn 世界坐标。
 */
export function spawnAlignExtraDeg(side: 'attack' | 'defense', spawn: MapSpawnRawPair): number {
  const vrx =
    side === 'attack' ? spawn.attacker.rx - spawn.defender.rx : spawn.defender.rx - spawn.attacker.rx
  const vry =
    side === 'attack' ? spawn.attacker.ry - spawn.defender.ry : spawn.defender.ry - spawn.attacker.ry
  if (!Number.isFinite(vrx) || !Number.isFinite(vry) || (Math.abs(vrx) < 1e-9 && Math.abs(vry) < 1e-9)) {
    return 0
  }
  const cur = Math.atan2(vry, vrx)
  const down = Math.PI / 2
  let diff = down - cur
  while (diff > Math.PI) diff -= 2 * Math.PI
  while (diff < -Math.PI) diff += 2 * Math.PI
  const deg = (diff * 180) / Math.PI
  /** 量化到 90°，避免任意小角让整张图看起来「歪向一边」 */
  return Math.round(deg / 90) * 90
}

const layoutByUuid = new Map<string, MapLineupLayout>()

function parseMapLineupLayoutFromData(d: unknown): MapLineupLayout {
  const row = d as {
    displayIcon?: string | null
    listViewIcon?: string | null
    xMultiplier?: number
    yMultiplier?: number
    xScalarToAdd?: number
    yScalarToAdd?: number
    callouts?: ApiCallout[] | null
  }

  const minimapUrl = row.displayIcon ?? row.listViewIcon ?? null
  const xM = Number(row.xMultiplier ?? 0)
  const yM = Number(row.yMultiplier ?? 0)
  const xA = Number(row.xScalarToAdd ?? 0)
  const yA = Number(row.yScalarToAdd ?? 0)
  const transform: MapTransform = { xMultiplier: xM, yMultiplier: yM, xScalarToAdd: xA, yScalarToAdd: yA }

  let spawnRaw: MapSpawnRawPair | null = null
  const usable = xM !== 0 || yM !== 0
  if (usable && Array.isArray(row.callouts)) {
    let atk: { rx: number; ry: number } | null = null
    let def: { rx: number; ry: number } | null = null
    for (const c of row.callouts) {
      if (!isSpawnCallout(c)) continue
      const loc = c?.location
      if (!loc || typeof loc.x !== 'number' || typeof loc.y !== 'number') continue
      const { rx, ry } = worldToMinimapRaw(loc.x, loc.y, transform)
      if (superIsAttacker(c) && !atk) atk = { rx, ry }
      if (superIsDefender(c) && !def) def = { rx, ry }
    }
    if (atk && def) spawnRaw = { attacker: atk, defender: def }
  }

  return { minimapUrl, spawnRaw }
}

/**
 * GET https://valorant-api.com/v1/maps/{mapUuid}
 * 返回小地图 URL + 攻守 spawn 线性坐标（用于朝向对齐）。
 */
export async function fetchMapLineupLayoutByUuid(mapUuid: string, signal?: AbortSignal): Promise<MapLineupLayout> {
  const key = mapUuid.toLowerCase()
  const cached = layoutByUuid.get(key)
  if (cached) return cached

  const res = await fetch(mapByUuidEndpoint(key), { signal })
  if (!res.ok) {
    const empty: MapLineupLayout = { minimapUrl: null, spawnRaw: null }
    layoutByUuid.set(key, empty)
    return empty
  }
  const j: unknown = await res.json()
  const d = (j as { data?: unknown }).data
  const layout = d ? parseMapLineupLayoutFromData(d) : { minimapUrl: null, spawnRaw: null }
  layoutByUuid.set(key, layout)
  return layout
}

export async function fetchMapLineupLayoutForDisplayName(
  displayName: string,
  signal?: AbortSignal,
): Promise<MapLineupLayout> {
  const index = await getMapDisplayNameToUuidIndex(signal)
  const uuid = index.get(displayName)
  if (!uuid) return { minimapUrl: null, spawnRaw: null }
  return fetchMapLineupLayoutByUuid(uuid, signal)
}

const minimapByUuid = new Map<string, string | null>()

/**
 * 单图接口：GET https://valorant-api.com/v1/maps/{mapUuid}
 * 小地图 URL 取自返回体的 displayIcon，缺省则用 listViewIcon。
 */
export async function fetchMinimapUrlForMapUuid(mapUuid: string, signal?: AbortSignal): Promise<string | null> {
  const layout = await fetchMapLineupLayoutByUuid(mapUuid, signal)
  const key = mapUuid.toLowerCase()
  minimapByUuid.set(key, layout.minimapUrl)
  return layout.minimapUrl
}

/** 根据与客户端一致的 displayName 解析 uuid 后，再请求单图接口 */
export async function fetchMinimapUrlForDisplayName(
  displayName: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const layout = await fetchMapLineupLayoutForDisplayName(displayName, signal)
  return layout.minimapUrl
}

export function clearMapMinimapUrlCaches(): void {
  displayNameToUuidPromise = null
  minimapByUuid.clear()
  layoutByUuid.clear()
}
