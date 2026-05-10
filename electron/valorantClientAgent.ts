/**
 * Read local player's selected agent (CharacterID) via Riot lockfile:
 * presence private payload, then pregame match Teams (same transport as map).
 */
import { AGENT_UUID_TO_DISPLAY_NAME } from './agentUuidTable'
import { basicAuthHeader, httpsGetLocal, readRiotLockfile } from './riotLocal'

const CLIENT_PLATFORM =
  'ew0KCSJwbGF0Zm9ybVR5cGUiOiAiUEMiLA0KCSJwbGF0Zm9ybU9TIjogIldpbmRvd3MiLA0KCSJwbGF0Zm9ybU9TVmVyc2lvbiI6ICIxMC4wLjE5MDQyLjEuMjU2LjY0Yml0IiwNCgkicGxhdGZvcm1DaGlwc2V0IjogIlVua25vd24iDQp9'

/** Align valorant-api displayName with lineup JSON `agent` field */
function lineupAgentFromDisplay(display: string): string {
  if (display === 'KAY/O') return 'KAYO'
  return display
}

function uuidToLineupAgent(characterUuid: string): string | null {
  const key = characterUuid.trim().toLowerCase()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key)) {
    return null
  }
  const display = AGENT_UUID_TO_DISPLAY_NAME[key]
  if (!display) return null
  return lineupAgentFromDisplay(display)
}

function findSelfCharacterIdInObject(obj: unknown, selfPuuid: string, depth = 0): string | null {
  if (depth > 28) return null
  const norm = selfPuuid.toLowerCase()

  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const o = obj as Record<string, unknown>
    const sub = o.Subject ?? o.subject
    if (typeof sub === 'string' && sub.toLowerCase() === norm) {
      const cid = o.CharacterID ?? o.characterId
      if (typeof cid === 'string') {
        const t = cid.trim()
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) {
          return t.toLowerCase()
        }
      }
    }
    for (const v of Object.values(o)) {
      const r = findSelfCharacterIdInObject(v, selfPuuid, depth + 1)
      if (r) return r
    }
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const r = findSelfCharacterIdInObject(item, selfPuuid, depth + 1)
      if (r) return r
    }
  }
  return null
}

function parsePresenceSelfCharacter(privateB64: string, puuid: string): string | null {
  try {
    const json = Buffer.from(privateB64, 'base64').toString('utf8')
    const data = JSON.parse(json) as unknown
    return findSelfCharacterIdInObject(data, puuid)
  } catch {
    return null
  }
}

function selfCharacterUuidFromPregameMatch(body: string, puuid: string): string | null {
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return null
  }
  const norm = puuid.toLowerCase()

  const walkTeams = (teams: unknown): string | null => {
    if (!Array.isArray(teams)) return null
    for (const team of teams) {
      if (!team || typeof team !== 'object') continue
      const t = team as Record<string, unknown>
      const players = t.Players ?? t.players
      if (!Array.isArray(players)) continue
      for (const pl of players) {
        if (!pl || typeof pl !== 'object') continue
        const o = pl as Record<string, unknown>
        const sub = o.Subject ?? o.subject
        if (typeof sub !== 'string' || sub.toLowerCase() !== norm) continue
        const cid = o.CharacterID ?? o.characterId
        if (typeof cid !== 'string' || !cid.trim()) return null
        const u = cid.trim()
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u)) {
          return u.toLowerCase()
        }
        return null
      }
    }
    return null
  }

  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    return walkTeams(d.Teams ?? d.teams)
  }
  return null
}

async function buildValorantMatchHeaders(
  port: string,
  basicAuth: string,
): Promise<Record<string, string> | null> {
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

  return {
    Authorization: `Bearer ${ent.accessToken}`,
    'X-Riot-Entitlements-JWT': ent.token,
    'X-Riot-ClientPlatform': CLIENT_PLATFORM,
    'X-Riot-ClientVersion': clientVersion,
  }
}

async function tryPregameSelfCharacterUuid(
  port: string,
  auth: string,
  puuid: string,
): Promise<string | null> {
  const apiHeaders = await buildValorantMatchHeaders(port, auth)
  if (!apiHeaders) return null

  const plRes = await httpsGetLocal(port, `/pregame/v1/players/${encodeURIComponent(puuid)}`, apiHeaders)
  if (plRes.status !== 200) return null

  let matchId: string | undefined
  try {
    const player = JSON.parse(plRes.body) as { MatchID?: string; matchId?: string }
    matchId = player.MatchID ?? player.matchId
  } catch {
    return null
  }
  if (!matchId) return null

  const mRes = await httpsGetLocal(
    port,
    `/pregame/v1/matches/${encodeURIComponent(matchId)}`,
    apiHeaders,
  )
  if (mRes.status !== 200) return null

  return selfCharacterUuidFromPregameMatch(mRes.body, puuid)
}

export type ValorantClientAgentResult = {
  agentId: string | null
  characterUuid: string | null
  source: 'presence' | 'pregame' | 'none'
  detail?: string
}

export async function getAgentFromValorantClient(): Promise<ValorantClientAgentResult> {
  const lock = await readRiotLockfile()
  if (!lock) {
    return { agentId: null, characterUuid: null, source: 'none', detail: 'no_lockfile' }
  }

  const auth = basicAuthHeader(lock.password)

  let puuid: string
  try {
    const sessionRes = await httpsGetLocal(lock.port, '/chat/v1/session', { Authorization: auth })
    if (sessionRes.status !== 200) {
      return {
        agentId: null,
        characterUuid: null,
        source: 'none',
        detail: `session_http_${sessionRes.status}`,
      }
    }
    const session = JSON.parse(sessionRes.body) as { puuid?: string }
    if (!session.puuid) {
      return { agentId: null, characterUuid: null, source: 'none', detail: 'no_puuid' }
    }
    puuid = session.puuid
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { agentId: null, characterUuid: null, source: 'none', detail: `session_err:${msg}` }
  }

  try {
    const presRes = await httpsGetLocal(lock.port, '/chat/v4/presences', { Authorization: auth })
    if (presRes.status !== 200) {
      return {
        agentId: null,
        characterUuid: null,
        source: 'none',
        detail: `presences_http_${presRes.status}`,
      }
    }
    const presences = JSON.parse(presRes.body) as {
      presences?: Array<{ puuid?: string; private?: string }>
    }
    const list = presences.presences ?? []
    const selfRow = list.find((p) => p.puuid === puuid)

    if (selfRow?.private) {
      const cid = parsePresenceSelfCharacter(selfRow.private, puuid)
      if (cid) {
        const agentId = uuidToLineupAgent(cid)
        return {
          agentId,
          characterUuid: cid,
          source: 'presence',
          detail: agentId ? undefined : 'unmapped_uuid',
        }
      }
    }

    const preCid = await tryPregameSelfCharacterUuid(lock.port, auth, puuid)
    if (preCid) {
      const agentId = uuidToLineupAgent(preCid)
      return {
        agentId,
        characterUuid: preCid,
        source: 'pregame',
        detail: agentId ? undefined : 'unmapped_uuid',
      }
    }

    if (!selfRow?.private) {
      return { agentId: null, characterUuid: null, source: 'none', detail: 'no_presence_private' }
    }
    return {
      agentId: null,
      characterUuid: null,
      source: 'none',
      detail: 'no_character_selected',
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { agentId: null, characterUuid: null, source: 'none', detail: `agent_err:${msg}` }
  }
}
