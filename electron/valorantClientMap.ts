/**
 * Read current map from the running Valorant client's local API (lockfile + chat presences,
 * then pregame match if needed). More reliable than screen OCR.
 */
import { basicAuthHeader, httpsGetLocal, httpsGetUrl, readRiotLockfile } from './riotLocal'
import { resolveValorantGlzHostname } from './riotGlz'

/** `/Game/Maps/{Folder}/...` folder name → lineup map id */
const MAP_FOLDER_TO_LINEUP_ID: Record<string, string> = {
  Ascent: 'Ascent',
  Duality: 'Bind',
  Triad: 'Haven',
  Bonsai: 'Split',
  Port: 'Icebox',
  Foxtrot: 'Breeze',
  Canyon: 'Fracture',
  Pitt: 'Pearl',
  Jam: 'Lotus',
  Juliett: 'Sunset',
  Infinity: 'Abyss',
  Rook: 'Corrode',
}

/** When pregame returns MapID as UUID (valorant-api.com) */
const MAP_UUID_TO_LINEUP_ID: Record<string, string> = {
  '7eaecc1b-4337-bbf6-6ab9-04b8f06b3319': 'Ascent',
  '2c9d57ec-4431-9c5e-2939-8f9ef6dd5cba': 'Bind',
  '2fb9a4fd-47b8-4e7d-a969-74b4046ebd53': 'Breeze',
  'b529448b-4d60-346e-e89e-00a4c527a405': 'Fracture',
  '2bee0dc9-4ffe-519b-1cbd-7fbe763a6047': 'Haven',
  'e2ad5c54-4114-a870-9641-8ea21279579a': 'Icebox',
  '2fe4ed3a-450a-948b-6d6b-e89a78e680a9': 'Lotus',
  'fd267378-4d1d-484f-ff52-77821ed10dc2': 'Pearl',
  'd960549e-485c-e861-8d71-aa9d1aed12a2': 'Split',
  '92584fbe-486a-b1b2-9faa-39b0f486b498': 'Sunset',
  '224b0a95-48b9-f703-1bd8-67aca101a61f': 'Abyss',
  '1c18ab1f-420d-0d8b-71d0-77ad3c439115': 'Corrode',
  '690b3ed2-4dff-945b-8223-6da834e30d24': 'District',
  '12452a9d-48c3-0b02-e7eb-0381c3520404': 'Kasbah',
  '2c09d728-42d5-30d8-43dc-96a05cc7ee9d': 'Drift',
  'd6336a5a-428f-c591-98db-c8a291159134': 'Glitch',
  'de28aa9b-4cbe-1003-320e-6cb3ec309557': 'Piazza',
}

const MAP_ASSET_RE = /\/Game\/Maps\/[^/\s"']+\/[^/\s"']+/

const CLIENT_PLATFORM =
  'ew0KCSJwbGF0Zm9ybVR5cGUiOiAiUEMiLA0KCSJwbGF0Zm9ybU9TIjogIldpbmRvd3MiLA0KCSJwbGF0Zm9ybU9TVmVyc2lvbiI6ICIxMC4wLjE5MDQyLjEuMjU2LjY0Yml0IiwNCgkicGxhdGZvcm1DaGlwc2V0IjogIlVua25vd24iDQp9'

/** TDM maps live under `/Game/Maps/HURM/...` (first path segment is not unique). */
const HURM_SUBFOLDER_TO_LINEUP_ID: Record<string, string> = {
  HURM_Alley: 'District',
  HURM_Bowl: 'Kasbah',
  HURM_Helix: 'Drift',
  HURM_HighTide: 'Glitch',
  HURM_Yard: 'Piazza',
}

function lineupMapIdFromAssetPath(mapPath: string | undefined | null): string | null {
  if (!mapPath || typeof mapPath !== 'string') return null
  const hurm = /\/Game\/Maps\/HURM\/([^/]+)\//.exec(mapPath)
  const hurmKey = hurm?.[1]
  if (hurmKey && HURM_SUBFOLDER_TO_LINEUP_ID[hurmKey]) {
    return HURM_SUBFOLDER_TO_LINEUP_ID[hurmKey]
  }
  const m = /\/Game\/Maps\/([^/]+)\//.exec(mapPath)
  const folder = m?.[1]
  if (!folder) return null
  return MAP_FOLDER_TO_LINEUP_ID[folder] ?? null
}

function lineupIdFromMapIdField(mapRaw: string): { mapId: string | null; assetPath: string | null } {
  if (mapRaw.includes('/Game/Maps/')) {
    return { mapId: lineupMapIdFromAssetPath(mapRaw), assetPath: mapRaw }
  }
  const u = mapRaw.toLowerCase()
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(u)) {
    return { mapId: MAP_UUID_TO_LINEUP_ID[u] ?? null, assetPath: null }
  }
  return { mapId: null, assetPath: null }
}

/** DFS — map path may appear nested in presence JSON */
function findAnyMapAssetPath(obj: unknown, depth = 0): string | null {
  if (depth > 24) return null
  if (typeof obj === 'string') {
    const m = MAP_ASSET_RE.exec(obj)
    return m ? m[0] : null
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const r = findAnyMapAssetPath(item, depth + 1)
      if (r) return r
    }
    return null
  }
  if (obj && typeof obj === 'object') {
    const o = obj as Record<string, unknown>
    for (const key of ['matchMap', 'partyOwnerMatchMap']) {
      const v = o[key]
      if (typeof v === 'string') {
        const m = MAP_ASSET_RE.exec(v)
        if (m) return m[0]
      }
    }
    for (const v of Object.values(o)) {
      const r = findAnyMapAssetPath(v, depth + 1)
      if (r) return r
    }
  }
  return null
}

function isRangeOrPractice(assetPath: string): boolean {
  return /Poveglia|\/Range|NPEV2|Shooting|Skirmish|\/Duel\/|Duel_1|Duel_2|Duel_3/i.test(assetPath)
}

function parsePrivatePresence(privateB64: string): string | null {
  try {
    const json = Buffer.from(privateB64, 'base64').toString('utf8')
    const data = JSON.parse(json) as Record<string, unknown>
    let p = findAnyMapAssetPath(data)
    if (p && isRangeOrPractice(p)) p = null
    return p
  } catch {
    return null
  }
}

export type ValorantClientMapResult = {
  mapId: string | null
  assetPath: string | null
  source: 'presence' | 'pregame' | 'none'
  detail?: string
}

async function tryPregameMatchMap(
  glzHost: string | null,
  port: string,
  basicAuth: string,
  puuid: string,
): Promise<ValorantClientMapResult | null> {
  const entRes = await httpsGetLocal(port, '/entitlements/v1/token', {
    Authorization: basicAuth,
  })
  if (entRes.status !== 200) return null

  let ent: { accessToken?: string; token?: string }
  try {
    ent = JSON.parse(entRes.body) as { accessToken?: string; token?: string }
  } catch {
    return null
  }
  if (!ent.accessToken || !ent.token) return null

  const sessRes = await httpsGetLocal(port, '/product-session/v1/external-sessions', {
    Authorization: basicAuth,
  })
  if (sessRes.status !== 200) return null

  let clientVersion = ''
  try {
    const ext = JSON.parse(sessRes.body) as Record<
      string,
      { patchlineFullName?: string; version?: string }
    >
    for (const v of Object.values(ext)) {
      if (v.patchlineFullName === 'VALORANT' && typeof v.version === 'string') {
        clientVersion = v.version
        break
      }
    }
  } catch {
    return null
  }
  if (!clientVersion) return null

  const apiHeaders: Record<string, string> = {
    Authorization: `Bearer ${ent.accessToken}`,
    'X-Riot-Entitlements-JWT': ent.token,
    'X-Riot-ClientPlatform': CLIENT_PLATFORM,
    'X-Riot-ClientVersion': clientVersion,
  }

  const playerPath = `/pregame/v1/players/${encodeURIComponent(puuid)}`
  const plRes = glzHost
    ? await httpsGetUrl(`https://${glzHost}${playerPath}`, apiHeaders)
    : await httpsGetLocal(port, playerPath, apiHeaders)
  if (plRes.status !== 200) return null

  let matchId: string | undefined
  try {
    const player = JSON.parse(plRes.body) as { MatchID?: string; matchId?: string }
    matchId = player.MatchID ?? player.matchId
  } catch {
    return null
  }
  if (!matchId) return null

  const matchPath = `/pregame/v1/matches/${encodeURIComponent(matchId)}`
  const mRes = glzHost
    ? await httpsGetUrl(`https://${glzHost}${matchPath}`, apiHeaders)
    : await httpsGetLocal(port, matchPath, apiHeaders)
  if (mRes.status !== 200) return null

  let mapRaw: string | undefined
  try {
    const match = JSON.parse(mRes.body) as { MapID?: string; mapId?: string }
    mapRaw = match.MapID ?? match.mapId
  } catch {
    return null
  }
  if (!mapRaw || typeof mapRaw !== 'string') return null

  const { mapId, assetPath } = lineupIdFromMapIdField(mapRaw.trim())
  return {
    mapId,
    assetPath,
    source: 'pregame',
    detail: mapId ? undefined : assetPath ? 'unmapped_asset' : 'unmapped_uuid',
  }
}

export async function getMapFromValorantClient(): Promise<ValorantClientMapResult> {
  const lock = await readRiotLockfile()
  if (!lock) {
    return { mapId: null, assetPath: null, source: 'none', detail: 'no_lockfile' }
  }

  const auth = basicAuthHeader(lock.password)

  let puuid: string
  let sessionPid: string | undefined
  let sessionRegion: string | undefined
  try {
    const sessionRes = await httpsGetLocal(lock.port, '/chat/v1/session', { Authorization: auth })
    if (sessionRes.status !== 200) {
      return {
        mapId: null,
        assetPath: null,
        source: 'none',
        detail: `session_http_${sessionRes.status}`,
      }
    }
    const session = JSON.parse(sessionRes.body) as { puuid?: string; pid?: string; region?: string }
    if (!session.puuid) {
      return { mapId: null, assetPath: null, source: 'none', detail: 'no_puuid' }
    }
    puuid = session.puuid
    sessionPid = session.pid
    sessionRegion = session.region
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { mapId: null, assetPath: null, source: 'none', detail: `session_err:${msg}` }
  }

  try {
    const presRes = await httpsGetLocal(lock.port, '/chat/v4/presences', { Authorization: auth })
    if (presRes.status !== 200) {
      return {
        mapId: null,
        assetPath: null,
        source: 'none',
        detail: `presences_http_${presRes.status}`,
      }
    }
    const presences = JSON.parse(presRes.body) as {
      presences?: Array<{ puuid?: string; private?: string; region?: string }>
    }
    const list = presences.presences ?? []

    const consider = (privateB64: string | undefined): ValorantClientMapResult | null => {
      if (!privateB64) return null
      const assetPath = parsePrivatePresence(privateB64)
      if (!assetPath) return null
      const mapId = lineupMapIdFromAssetPath(assetPath)
      return {
        mapId,
        assetPath,
        source: 'presence',
        detail: mapId ? undefined : 'unmapped_asset',
      }
    }

    const selfRow = list.find((p) => p.puuid === puuid)
    const glzHost = resolveValorantGlzHostname({
      presenceRegion: selfRow?.region,
      sessionRegion,
      sessionPid,
    })
    const selfResult = consider(selfRow?.private)
    if (selfResult?.assetPath) {
      return selfResult
    }

    for (const p of list) {
      if (p.puuid === puuid) continue
      const r = consider(p.private)
      if (r?.assetPath) return r
    }

    const pregame = await tryPregameMatchMap(glzHost, lock.port, auth, puuid)
    if (pregame?.mapId || pregame?.assetPath) {
      return pregame
    }

    if (!selfRow?.private) {
      return { mapId: null, assetPath: null, source: 'none', detail: 'no_presence_private' }
    }
    return { mapId: null, assetPath: null, source: 'none', detail: 'no_map_in_presence' }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { mapId: null, assetPath: null, source: 'none', detail: `presences_err:${msg}` }
  }
}
