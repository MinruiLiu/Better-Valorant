/** Map id from Riot local client (lockfile APIs). No screen capture / OCR. */

export type MapDetectResult = {
  mapId: string | null
  rawText: string
}

export async function fetchValorantMapFromClient(): Promise<MapDetectResult> {
  const api = window.electronAPI
  if (!api?.getValorantClientMap) {
    return { mapId: null, rawText: '[client] 无 Electron API（请用桌面应用运行）' }
  }
  try {
    const r = await api.getValorantClientMap()
    if (r.mapId) {
      const bits = [`map=${r.mapId}`, `src=${r.source ?? '?'}`]
      if (r.assetPath) bits.push(`path=${r.assetPath}`)
      if (r.detail) bits.push(`detail=${r.detail}`)
      return { mapId: r.mapId, rawText: `[client] ${bits.join(' ')}` }
    }
    const parts = [`detail=${r.detail ?? 'unknown'}`]
    if (r.assetPath) parts.push(`path=${r.assetPath}`)
    return {
      mapId: null,
      rawText: `[client] 未解析地图（${parts.join(' ')}）`,
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { mapId: null, rawText: `[client] 请求失败：${msg}` }
  }
}
