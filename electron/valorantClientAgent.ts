/**
 * Read local player's selected agent (CharacterID) via Riot lockfile:
 * presence (`private` + `packedData` / `social_actor_*`), then party / pregame / core on **GLZ**.
 */
import { AGENT_UUID_TO_DISPLAY_NAME } from './agentUuidTable'
import {
  COMPACT_UUID_RE,
  extractCharacterUuidFromClientJsonTree,
  normalizeCharacterUuidString,
  puuidCompact,
  puuidEquals,
} from './valorantAgentPayload'
import { basicAuthHeader, httpsGetLocal, httpsGetUrl, readRiotLockfile, unwrapRiotLocalJsonRoot } from './riotLocal'
import { resolveValorantGlzHostname } from './riotGlz'
import { readValorantAgentWsCache, touchValorantAgentWs, getValorantAgentWsDebugBlock } from './valorantAgentWs'

const CLIENT_PLATFORM =
  'ew0KCSJwbGF0Zm9ybVR5cGUiOiAiUEMiLA0KCSJwbGF0Zm9ybU9TIjogIldpbmRvd3MiLA0KCSJwbGF0Zm9ybU9TVmVyc2lvbiI6ICIxMC4wLjE5MDQyLjEuMjU2LjY0Yml0IiwNCgkicGxhdGZvcm1DaGlwc2V0IjogIlVua25vd24iDQp9'

function clipHttpBody(body: string, max = 3500): string {
  const t = body.replace(/\r\n/g, '\n')
  if (t.length <= max) return t
  return `${t.slice(0, max)}\n… clipped total ${body.length} bytes`
}

/** Align valorant-api displayName with lineup JSON `agent` field */
function lineupAgentFromDisplay(display: string): string {
  if (display === 'KAY/O') return 'KAYO'
  return display
}

function presencePuuid(row: { puuid?: string; PUUID?: string }): string | undefined {
  return row.puuid ?? row.PUUID
}

function presencePrivate(row: { private?: string; Private?: string } | undefined): string | undefined {
  if (!row) return undefined
  return row.private ?? row.Private
}

/** `X-Riot-ClientVersion` when `/product-session/v1/external-sessions` is empty or renamed */
function partyClientVersionFromPresencePrivate(privateB64: string | undefined): string | null {
  if (!privateB64) return null
  try {
    const data = JSON.parse(Buffer.from(privateB64, 'base64').toString('utf8')) as unknown
    const walk = (obj: unknown, depth: number): string | null => {
      if (depth > 24) return null
      if (!obj || typeof obj !== 'object') return null
      if (Array.isArray(obj)) {
        for (const x of obj) {
          const r = walk(x, depth + 1)
          if (r) return r
        }
        return null
      }
      const o = obj as Record<string, unknown>
      for (const key of ['partyClientVersion', 'PartyClientVersion', 'clientVersion', 'ClientVersion']) {
        const v = o[key]
        if (typeof v === 'string') {
          const t = v.trim()
          if (t.length >= 8 && isPlausibleValorantClientVersion(t)) return t
        }
      }
      for (const v of Object.values(o)) {
        const r = walk(v, depth + 1)
        if (r) return r
      }
      return null
    }
    return walk(data, 0)
  } catch {
    return null
  }
}

/** Match/pregame local APIs expect a shipping string like `release-12.08-...`, not hex build ids. */
function isPlausibleValorantClientVersion(v: string): boolean {
  const t = v.trim()
  if (t.length < 8) return false
  if (/^release-/i.test(t)) return true
  return false
}

function firstPartyClientVersionFromPresenceList(
  list: Array<{ private?: string; Private?: string }>,
): string | null {
  for (const row of list) {
    const v = partyClientVersionFromPresencePrivate(presencePrivate(row))
    if (v) return v
  }
  return null
}

function extractValorantClientVersionFromExternalSessionsBody(body: string): string | null {
  try {
    const ext = JSON.parse(body) as Record<
      string,
      { patchlineFullName?: string; version?: string; productId?: string }
    >
    const candidates: string[] = []
    for (const v of Object.values(ext)) {
      if (typeof v?.version !== 'string') continue
      const ver = v.version.trim()
      if (!isPlausibleValorantClientVersion(ver)) continue
      const pl = (v.patchlineFullName ?? '').toLowerCase()
      const pid = (v.productId ?? '').toLowerCase()
      if (/valorant/i.test(pl) || pid === 'valorant') {
        return ver
      }
      candidates.push(ver)
    }
    /** Prefer any `release-*` version over unrelated session rows */
    if (candidates.length > 0) return candidates[0] ?? null
    for (const v of Object.values(ext)) {
      if (typeof v?.version !== 'string') continue
      const ver = v.version.trim()
      if (isPlausibleValorantClientVersion(ver)) return ver
    }
  } catch {
    return null
  }
  return null
}

function uuidToLineupAgent(characterUuid: string): string | null {
  const dashed = normalizeCharacterUuidString(characterUuid)
  if (!dashed) return null
  const display = AGENT_UUID_TO_DISPLAY_NAME[dashed]
  if (!display) return null
  return lineupAgentFromDisplay(display)
}

function parsePresenceSelfCharacter(privateB64: string, puuid: string): string | null {
  try {
    const json = Buffer.from(privateB64, 'base64').toString('utf8')
    const data = JSON.parse(json) as unknown
    return extractCharacterUuidFromClientJsonTree(data, puuid)
  } catch {
    return null
  }
}

/** Pregame/core player JSON often includes CharacterID without fetching the match. */
function selfCharacterUuidFromPlayerEndpointBody(body: string, puuid: string): string | null {
  let data: Record<string, unknown>
  try {
    data = unwrapRiotLocalJsonRoot(JSON.parse(body)) as Record<string, unknown>
  } catch {
    return null
  }
  const norm = puuidCompact(puuid)
  const sub = data.Subject ?? data.subject
  if (typeof sub === 'string' && puuidCompact(sub) === norm) {
    for (const key of ['CharacterID', 'characterId', 'CharacterId', 'character_id']) {
      const u = normalizeCharacterUuidString(data[key] as string | undefined)
      if (u) return u
    }
  }
  for (const key of ['CharacterID', 'characterId', 'CharacterId', 'character_id']) {
    const u = normalizeCharacterUuidString(data[key] as string | undefined)
    if (u) return u
  }
  return null
}

function selfCharacterUuidFromPregameMatch(body: string, puuid: string): string | null {
  let data: unknown
  try {
    data = unwrapRiotLocalJsonRoot(JSON.parse(body))
  } catch {
    return null
  }
  const norm = puuidCompact(puuid)

  const walkPlayerList = (players: unknown): string | null => {
    if (!Array.isArray(players)) return null
    for (const pl of players) {
      if (!pl || typeof pl !== 'object') continue
      const o = pl as Record<string, unknown>
      const sub = subjectKeyVariants(o)
      if (!sub || puuidCompact(sub) !== norm) continue
      const u = characterUuidFromMemberishObject(o)
      if (u) return u
    }
    return null
  }

  const walkTeams = (teams: unknown): string | null => {
    if (!Array.isArray(teams)) return null
    for (const team of teams) {
      if (!team || typeof team !== 'object') continue
      const t = team as Record<string, unknown>
      const players = t.Players ?? t.players
      const hit = walkPlayerList(players)
      if (hit) return hit
    }
    return null
  }

  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    /** Official pregame match JSON uses `Teams` in some builds, `AllyTeam`/`EnemyTeam` in others (Riot pregame schema). */
    const fromTeams = walkTeams(d.Teams ?? d.teams)
    if (fromTeams) return fromTeams
    for (const key of ['AllyTeam', 'allyTeam', 'EnemyTeam', 'enemyTeam']) {
      const team = d[key]
      if (!team || typeof team !== 'object' || Array.isArray(team)) continue
      const t = team as Record<string, unknown>
      const hit = walkPlayerList(t.Players ?? t.players)
      if (hit) return hit
    }
    const fromPlayers = walkPlayerList(d.Players ?? d.players)
    if (fromPlayers) return fromPlayers
    for (const o of collectAllNestedObjects(data)) {
      const sub = subjectKeyVariants(o)
      if (!sub || puuidCompact(sub) !== norm) continue
      const u = characterUuidFromMemberishObject(o)
      if (u) return u
    }
  }
  return null
}

function partyIdFromDecodedPresence(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const o = data as Record<string, unknown>
  for (const key of ['partyId', 'PartyID', 'PartyId', 'CurrentPartyID', 'currentPartyId']) {
    const v = o[key]
    if (typeof v !== 'string') continue
    const t = v.trim()
    const dashed = normalizeCharacterUuidString(t)
    if (dashed) return dashed
    if (COMPACT_UUID_RE.test(t.replace(/-/g, ''))) {
      return normalizeCharacterUuidString(t.replace(/-/g, ''))
    }
  }
  return null
}

function partyIdFromPresenceB64(privateB64: string | undefined): string | null {
  if (!privateB64) return null
  try {
    const data = JSON.parse(Buffer.from(privateB64, 'base64').toString('utf8')) as unknown
    return partyIdFromDecodedPresence(data)
  } catch {
    return null
  }
}

function firstPartyIdFromPresenceList(
  list: Array<{ private?: string; Private?: string }>,
  preferPrivate?: string,
): string | null {
  if (preferPrivate) {
    const a = partyIdFromPresenceB64(preferPrivate)
    if (a) return a
  }
  for (const row of list) {
    const id = partyIdFromPresenceB64(presencePrivate(row))
    if (id) return id
  }
  return null
}

/**
 * Local `GET /party/.../{id}` often rejects bare UUID (`Invalid URI format`); presence may carry
 * `rprn:party:valorant:{uuid}` in `packedData` / nested JSON.
 */
function partyRestIdCandidatesFromDecoded(data: unknown): string[] {
  const out: string[] = []
  const uuid = partyIdFromDecodedPresence(data)
  if (uuid) {
    const dashed = normalizeCharacterUuidString(uuid) ?? uuid
    out.push(dashed)
    out.push(`rprn:party:valorant:${dashed}`)
  }
  const collectRprn = (obj: unknown, depth: number): void => {
    if (depth > 24 || obj === null || obj === undefined) return
    if (typeof obj === 'string') {
      if (/rprn:party:valorant:/i.test(obj)) {
        const t = obj.trim()
        if (t && !out.includes(t)) out.push(t)
      }
      return
    }
    if (typeof obj !== 'object') return
    if (Array.isArray(obj)) {
      for (const x of obj) collectRprn(x, depth + 1)
      return
    }
    for (const v of Object.values(obj as Record<string, unknown>)) collectRprn(v, depth + 1)
  }
  collectRprn(data, 0)
  return [...new Set(out)]
}

function collectAllNestedObjects(root: unknown, maxDepth = 32): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  const walk = (x: unknown, depth: number) => {
    if (depth > maxDepth || x === null || x === undefined) return
    if (typeof x !== 'object') return
    if (Array.isArray(x)) {
      for (const y of x) walk(y, depth + 1)
      return
    }
    out.push(x as Record<string, unknown>)
    for (const v of Object.values(x as Record<string, unknown>)) walk(v, depth + 1)
  }
  walk(root, 0)
  return out
}

function subjectKeyVariants(o: Record<string, unknown>): string | undefined {
  const v =
    o.Subject ??
    o.subject ??
    o.PlayerSubject ??
    o.playerSubject ??
    o.PlayerUUID ??
    o.playerUUID ??
    o.puuid ??
    o.PUUID
  return typeof v === 'string' ? v : undefined
}

function characterUuidFromMemberishObject(o: Record<string, unknown>, depth = 0): string | null {
  if (depth > 10) return null
  const directKeys = [
    'CharacterID',
    'characterId',
    'CharacterId',
    'CharacterUUID',
    'characterUUID',
    'SelectedCharacterID',
    'selectedCharacterID',
    'SelectedAgentID',
    'selectedAgentID',
    'AgentID',
    'agentId',
    'LockedCharacterID',
    'lockedCharacterID',
  ]
  for (const key of directKeys) {
    const u = normalizeCharacterUuidString(o[key] as string | undefined)
    if (u) return u
  }
  for (const [k, v] of Object.entries(o)) {
    if (typeof v !== 'string') continue
    if (!/character|agent|selected|lock|playable/i.test(k)) continue
    const u = normalizeCharacterUuidString(v)
    if (u) return u
  }
  const nestedKeys = ['Player', 'player', 'Member', 'member', 'Agent', 'agent', 'Identity', 'identity']
  for (const nk of nestedKeys) {
    const inner = o[nk]
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) continue
    const u = characterUuidFromMemberishObject(inner as Record<string, unknown>, depth + 1)
    if (u) return u
  }
  return null
}

function extractSelfCharacterFromPartyBody(body: string, sessionPuuid: string): string | null {
  let data: unknown
  try {
    data = unwrapRiotLocalJsonRoot(JSON.parse(body))
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null

  const selfNorm = puuidCompact(sessionPuuid)

  const walkMembers = (members: unknown): string | null => {
    if (!Array.isArray(members)) return null
    for (const m of members) {
      if (!m || typeof m !== 'object') continue
      const o = m as Record<string, unknown>
      const sub = subjectKeyVariants(o)
      if (!sub || puuidCompact(sub) !== selfNorm) continue
      const u = characterUuidFromMemberishObject(o)
      if (u) return u
    }
    return null
  }

  const d = data as Record<string, unknown>
  const memberArrays = [
    d.Members,
    d.members,
    d.Roster,
    d.roster,
    d.PartyMembers,
    d.partyMembers,
    d.Players,
    d.players,
    (d.Party as Record<string, unknown> | undefined)?.Members,
    (d.Party as Record<string, unknown> | undefined)?.members,
    (d.party as Record<string, unknown> | undefined)?.Members,
    (d.party as Record<string, unknown> | undefined)?.members,
  ]

  for (const arr of memberArrays) {
    if (Array.isArray(arr)) {
      const hit = walkMembers(arr)
      if (hit) return hit
    }
  }

  /** Membership is an object of team arrays, not a flat Members list */
  const membership = d.CustomGameData as Record<string, unknown> | undefined
  const mem = membership?.Membership as Record<string, unknown> | undefined
  if (mem && typeof mem === 'object') {
    for (const v of Object.values(mem)) {
      const hit = walkMembers(v)
      if (hit) return hit
    }
  }

  /** Last resort: any object whose Subject matches self, then character-ish fields anywhere on it */
  for (const o of collectAllNestedObjects(data)) {
    const sub = subjectKeyVariants(o)
    if (!sub || puuidCompact(sub) !== selfNorm) continue
    const u = characterUuidFromMemberishObject(o)
    if (u) return u
  }

  return null
}

function pregameMatchIdFromDecodedPresence(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const o = data as Record<string, unknown>
  for (const key of ['MatchID', 'matchId', 'PregameMatchID', 'pregameMatchId']) {
    const v = o[key]
    if (typeof v !== 'string' || !v.trim()) continue
    const t = v.trim()
    const dashed = normalizeCharacterUuidString(t)
    if (dashed) return dashed
    const compact = t.replace(/-/g, '')
    if (COMPACT_UUID_RE.test(compact)) return normalizeCharacterUuidString(compact)
  }
  return null
}

function findPregameMatchIdDeep(obj: unknown, depth = 0): string | null {
  if (depth > 26) return null
  if (!obj || typeof obj !== 'object') return null
  if (Array.isArray(obj)) {
    for (const x of obj) {
      const r = findPregameMatchIdDeep(x, depth + 1)
      if (r) return r
    }
    return null
  }
  const o = obj as Record<string, unknown>
  for (const [k, v] of Object.entries(o)) {
    if (typeof v !== 'string' || !v.trim()) continue
    if (!/matchid|match_id/i.test(k)) continue
    const t = v.trim()
    const dashed = normalizeCharacterUuidString(t)
    if (dashed) return dashed
    const compact = t.replace(/-/g, '')
    if (COMPACT_UUID_RE.test(compact)) return normalizeCharacterUuidString(compact)
  }
  for (const v of Object.values(o)) {
    const r = findPregameMatchIdDeep(v, depth + 1)
    if (r) return r
  }
  return null
}

function extractPregameMatchIdFromPresencePayload(data: unknown): string | null {
  return pregameMatchIdFromDecodedPresence(data) ?? findPregameMatchIdDeep(data)
}

async function tryPregameSelfCharacterFromMatchIdOnly(
  glzHost: string | null,
  port: string,
  auth: string,
  matchId: string,
  puuid: string,
  clientVersionHint?: string | null,
  log?: (s: string) => void,
): Promise<string | null> {
  const apiHeaders = await buildValorantMatchHeaders(port, auth, clientVersionHint, log)
  if (!apiHeaders) return null
  const enc = encodeURIComponent(matchId)
  const path = `/pregame/v1/matches/${enc}`
  const mRes = glzHost
    ? await httpsGetUrl(`https://${glzHost}${path}`, apiHeaders)
    : await httpsGetLocal(port, path, apiHeaders)
  if (log) {
    log(
      `--- GET ${glzHost ? `https://${glzHost}` : 'local'}${path} http=${mRes.status} ---`,
    )
    log(clipHttpBody(mRes.body))
  }
  if (mRes.status !== 200) return null
  return selfCharacterUuidFromPregameMatch(mRes.body, puuid)
}

async function tryPartySelfCharacterUuid(
  glzHost: string | null,
  port: string,
  auth: string,
  partyIds: string[],
  sessionPuuid: string,
  clientVersionHint?: string | null,
  log?: (s: string) => void,
): Promise<string | null> {
  if (partyIds.length === 0) return null
  const bearerHeaders = await buildValorantMatchHeaders(port, auth, clientVersionHint, log)
  /** Official GLZ path is `/parties/v1/parties/{id}`; lockfile-only stacks sometimes expose `/party/v1/...`. */
  const bases = glzHost
    ? ['/parties/v1/parties/', '/party/v1/parties/', '/party/v2/parties/']
    : ['/party/v1/parties/', '/parties/v1/parties/', '/party/v2/parties/']

  const doGet = (path: string, headers: Record<string, string>) =>
    glzHost ? httpsGetUrl(`https://${glzHost}${path}`, headers) : httpsGetLocal(port, path, headers)

  for (const partyId of partyIds) {
    const enc = encodeURIComponent(partyId)
    for (const base of bases) {
      const path = `${base}${enc}`
      const resBasic = await doGet(path, { Authorization: auth })
      if (log) {
        const cidB =
          resBasic.status === 200 ? extractSelfCharacterFromPartyBody(resBasic.body, sessionPuuid) : null
        log(
          `--- party GET ${glzHost ? `https://${glzHost}` : 'local'}${path} (Basic) http=${resBasic.status} extract=${cidB ?? 'n/a'} ---`,
        )
        log(clipHttpBody(resBasic.body))
      }
      if (resBasic.status === 200) {
        const cid = extractSelfCharacterFromPartyBody(resBasic.body, sessionPuuid)
        if (cid) return cid
      }
      if (bearerHeaders) {
        const resBearer = await doGet(path, bearerHeaders)
        if (log) {
          const cidBr =
            resBearer.status === 200 ? extractSelfCharacterFromPartyBody(resBearer.body, sessionPuuid) : null
          log(
            `--- party GET ${glzHost ? `https://${glzHost}` : 'local'}${path} (Bearer) http=${resBearer.status} extract=${cidBr ?? 'n/a'} ---`,
          )
          log(clipHttpBody(resBearer.body))
        }
        if (resBearer.status === 200) {
          const cid = extractSelfCharacterFromPartyBody(resBearer.body, sessionPuuid)
          if (cid) return cid
        }
      }
    }
  }
  return null
}

async function buildValorantMatchHeaders(
  port: string,
  basicAuth: string,
  clientVersionHint?: string | null,
  log?: (s: string) => void,
): Promise<Record<string, string> | null> {
  const entRes = await httpsGetLocal(port, '/entitlements/v1/token', {
    Authorization: basicAuth,
  })
  if (log) {
    log(`--- GET /entitlements/v1/token http=${entRes.status} len=${entRes.body.length} ---`)
    if (entRes.status === 200) {
      try {
        const j = JSON.parse(entRes.body) as Record<string, unknown>
        log(`  json keys: ${Object.keys(j).join(', ')}`)
      } catch {
        log(`  (body not JSON)`)
      }
    } else log(clipHttpBody(entRes.body, 1200))
  }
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

  let clientVersion = ''
  if (sessRes.status === 200) {
    clientVersion = extractValorantClientVersionFromExternalSessionsBody(sessRes.body) ?? ''
  }
  if (!isPlausibleValorantClientVersion(clientVersion)) {
    clientVersion = ''
  }
  if (!clientVersion && clientVersionHint) {
    const h = clientVersionHint.trim()
    if (h.length >= 8 && isPlausibleValorantClientVersion(h)) clientVersion = h
  }
  if (log) {
    log(
      `--- GET /product-session/v1/external-sessions http=${sessRes.status} len=${sessRes.body.length} clientVersion="${clientVersion}" ---`,
    )
    log(clipHttpBody(sessRes.body, 2500))
  }
  if (!clientVersion) return null

  return {
    Authorization: `Bearer ${ent.accessToken}`,
    'X-Riot-Entitlements-JWT': ent.token,
    'X-Riot-ClientPlatform': CLIENT_PLATFORM,
    'X-Riot-ClientVersion': clientVersion,
  }
}

async function tryMatchSelfCharacterUuid(
  glzHost: string | null,
  port: string,
  auth: string,
  puuid: string,
  phase: 'pregame' | 'core',
  clientVersionHint?: string | null,
  log?: (s: string) => void,
): Promise<string | null> {
  const apiHeaders = await buildValorantMatchHeaders(port, auth, clientVersionHint, log)
  if (!apiHeaders) return null

  const base = phase === 'pregame' ? 'pregame/v1' : 'core-game/v1'
  const plPath = `/${base}/players/${encodeURIComponent(puuid)}`
  const plRes = glzHost
    ? await httpsGetUrl(`https://${glzHost}${plPath}`, apiHeaders)
    : await httpsGetLocal(port, plPath, apiHeaders)
  if (log) {
    log(`--- GET ${glzHost ? `https://${glzHost}` : 'local'}${plPath} (${phase}) http=${plRes.status} ---`)
    log(clipHttpBody(plRes.body))
  }
  if (plRes.status !== 200) return null

  const fromPlayer = selfCharacterUuidFromPlayerEndpointBody(plRes.body, puuid)
  if (fromPlayer) return fromPlayer

  let matchId: string | undefined
  try {
    const player = unwrapRiotLocalJsonRoot(JSON.parse(plRes.body)) as {
      MatchID?: string
      matchId?: string
    }
    matchId = player.MatchID ?? player.matchId
  } catch {
    return null
  }
  if (!matchId) return null

  const mPath = `/${base}/matches/${encodeURIComponent(matchId)}`
  const mRes = glzHost
    ? await httpsGetUrl(`https://${glzHost}${mPath}`, apiHeaders)
    : await httpsGetLocal(port, mPath, apiHeaders)
  if (log) {
    log(`--- GET ${glzHost ? `https://${glzHost}` : 'local'}${mPath} http=${mRes.status} ---`)
    log(clipHttpBody(mRes.body))
  }
  if (mRes.status !== 200) return null

  return selfCharacterUuidFromPregameMatch(mRes.body, puuid)
}

export type ValorantClientAgentResult = {
  agentId: string | null
  characterUuid: string | null
  source: 'websocket' | 'presence' | 'party' | 'pregame' | 'coregame' | 'none'
  detail?: string
  /** Filled when `getAgentFromValorantClient({ verbose: true })` — HTTP/WS snippets for troubleshooting. */
  debug?: string
}

export type GetAgentOptions = { verbose?: boolean }

export async function getAgentFromValorantClient(
  opts?: GetAgentOptions,
): Promise<ValorantClientAgentResult> {
  const verbose = opts?.verbose === true
  const lines: string[] = []
  const trace = (msg: string) => {
    if (verbose) lines.push(msg)
  }
  const finish = (r: ValorantClientAgentResult): ValorantClientAgentResult => {
    if (!verbose) return r
    return {
      ...r,
      debug: [
        `=== Better Valorant agent probe @ ${new Date().toISOString()} ===`,
        ...lines,
        '',
        '=== WebSocket ring ===',
        getValorantAgentWsDebugBlock(),
      ].join('\n'),
    }
  }

  const lock = await readRiotLockfile()
  if (!lock) {
    trace('No lockfile at %LocalAppData%\\Riot Games\\Riot Client\\Config\\lockfile')
    return finish({ agentId: null, characterUuid: null, source: 'none', detail: 'no_lockfile' })
  }
  trace(`Lockfile: port=${lock.port} password_len=${lock.password.length}`)

  const auth = basicAuthHeader(lock.password)

  let puuid: string
  let sessionPid: string | undefined
  let sessionRegion: string | undefined
  try {
    const sessionRes = await httpsGetLocal(lock.port, '/chat/v1/session', { Authorization: auth })
    trace(`GET /chat/v1/session -> http ${sessionRes.status}`)
    trace(clipHttpBody(sessionRes.body))
    if (sessionRes.status !== 200) {
      return finish({
        agentId: null,
        characterUuid: null,
        source: 'none',
        detail: `session_http_${sessionRes.status}`,
      })
    }
    const session = JSON.parse(sessionRes.body) as {
      puuid?: string
      pid?: string
      region?: string
    }
    if (!session.puuid) {
      return finish({ agentId: null, characterUuid: null, source: 'none', detail: 'no_puuid' })
    }
    puuid = session.puuid
    sessionPid = session.pid
    sessionRegion = session.region
    trace(`Using session puuid=${puuid}`)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    trace(`Session exception: ${msg}`)
    return finish({ agentId: null, characterUuid: null, source: 'none', detail: `session_err:${msg}` })
  }

  touchValorantAgentWs(lock.port, lock.password, puuid)

  try {
    const wsSnap = readValorantAgentWsCache(puuid, 120_000)
    if (wsSnap?.characterUuid) {
      trace(`Early hit: WebSocket cache characterUuid=${wsSnap.characterUuid}`)
      const agentId = uuidToLineupAgent(wsSnap.characterUuid)
      return finish({
        agentId,
        characterUuid: wsSnap.characterUuid,
        source: 'websocket',
        detail: agentId ? undefined : 'unmapped_uuid',
      })
    }

    const presRes = await httpsGetLocal(lock.port, '/chat/v4/presences', { Authorization: auth })
    trace(`GET /chat/v4/presences -> http ${presRes.status}`)
    trace(clipHttpBody(presRes.body, 8000))
    if (presRes.status !== 200) {
      return finish({
        agentId: null,
        characterUuid: null,
        source: 'none',
        detail: `presences_http_${presRes.status}`,
      })
    }
    const presences = JSON.parse(presRes.body) as {
      presences?: Array<{
        puuid?: string
        PUUID?: string
        private?: string
        Private?: string
        region?: string
      }>
    }
    const list = presences.presences ?? []
    const selfRow = list.find((p) => puuidEquals(presencePuuid(p), puuid))
    const selfPrivate = presencePrivate(selfRow)
    const glzHost = resolveValorantGlzHostname({
      presenceRegion: selfRow?.region,
      sessionRegion,
      sessionPid,
    })
    trace(`glzHost=${glzHost ?? '(null)'}`)
    trace(
      `Presences count=${list.length} selfRow=${selfRow ? 'found' : 'MISSING'} selfPrivate_len=${selfPrivate?.length ?? 0}`,
    )
    if (selfPrivate) {
      try {
        const dec = Buffer.from(selfPrivate, 'base64').toString('utf8')
        trace('Self presence private decoded (preview):')
        trace(clipHttpBody(dec, 4000))
      } catch (e) {
        trace(`Self private base64 decode failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    const clientVersionHint =
      partyClientVersionFromPresencePrivate(selfPrivate) ??
      firstPartyClientVersionFromPresenceList(list)
    trace(`clientVersionHint=${clientVersionHint ?? '(null)'}`)

    if (selfPrivate) {
      const cid = parsePresenceSelfCharacter(selfPrivate, puuid)
      trace(`parsePresenceSelfCharacter -> ${cid ?? 'null'}`)
      if (cid) {
        const agentId = uuidToLineupAgent(cid)
        return finish({
          agentId,
          characterUuid: cid,
          source: 'presence',
          detail: agentId ? undefined : 'unmapped_uuid',
        })
      }
    }

    /** Character often only appears in `packedData` as `activity.actors[]` → `social_actor_{uuid}`. */
    const rowPacked = (selfRow as { packedData?: string } | undefined)?.packedData
    if (rowPacked) {
      try {
        const packed = JSON.parse(Buffer.from(rowPacked, 'base64').toString('utf8')) as unknown
        const cidPacked = extractCharacterUuidFromClientJsonTree(packed, puuid)
        trace(`parsePackedDataSelfCharacter -> ${cidPacked ?? 'null'}`)
        if (cidPacked) {
          const agentId = uuidToLineupAgent(cidPacked)
          return finish({
            agentId,
            characterUuid: cidPacked,
            source: 'presence',
            detail: agentId ? undefined : 'unmapped_uuid',
          })
        }
      } catch (e) {
        trace(`packedData character parse error: ${e instanceof Error ? e.message : String(e)}`)
      }
    }

    const partyId = firstPartyIdFromPresenceList(list, selfPrivate)
    trace(`partyId from presence=${partyId ?? '(null)'}`)

    const partyCandidatesOrdered: string[] = []
    const pushPartyCand = (s: string | null | undefined) => {
      if (!s) return
      const t = s.trim()
      if (!t) return
      if (!partyCandidatesOrdered.includes(t)) partyCandidatesOrdered.push(t)
    }

    const selfRowExt = selfRow as
      | { private?: string; Private?: string; packedData?: string }
      | undefined
    if (selfRowExt?.packedData) {
      try {
        const packed = JSON.parse(Buffer.from(selfRowExt.packedData, 'base64').toString('utf8')) as unknown
        for (const c of partyRestIdCandidatesFromDecoded(packed)) pushPartyCand(c)
      } catch {
        /* ignore */
      }
    }
    if (selfPrivate) {
      try {
        const dec = JSON.parse(Buffer.from(selfPrivate, 'base64').toString('utf8')) as unknown
        for (const c of partyRestIdCandidatesFromDecoded(dec)) pushPartyCand(c)
      } catch {
        /* ignore */
      }
    }
    if (partyId) {
      const dashed = normalizeCharacterUuidString(partyId) ?? partyId.trim()
      pushPartyCand(dashed)
      pushPartyCand(`rprn:party:valorant:${dashed}`)
    }
    trace(`party REST candidates: ${partyCandidatesOrdered.join(' | ') || '(none)'}`)

    if (partyCandidatesOrdered.length > 0) {
      trace('--- tryPartySelfCharacterUuid ---')
      const partyCid = await tryPartySelfCharacterUuid(
        glzHost,
        lock.port,
        auth,
        partyCandidatesOrdered,
        puuid,
        clientVersionHint,
        verbose ? trace : undefined,
      )
      trace(`party extract result -> ${partyCid ?? 'null'}`)
      if (partyCid) {
        const agentId = uuidToLineupAgent(partyCid)
        return finish({
          agentId,
          characterUuid: partyCid,
          source: 'party',
          detail: agentId ? undefined : 'unmapped_uuid',
        })
      }
    }

    if (selfPrivate) {
      try {
        const decoded = JSON.parse(Buffer.from(selfPrivate, 'base64').toString('utf8')) as unknown
        const mid = extractPregameMatchIdFromPresencePayload(decoded)
        trace(`pregame matchId from presence private -> ${mid ?? 'null'}`)
        if (mid) {
          trace('--- tryPregameSelfCharacterFromMatchIdOnly ---')
          const preFromMatch = await tryPregameSelfCharacterFromMatchIdOnly(
            glzHost,
            lock.port,
            auth,
            mid,
            puuid,
            clientVersionHint,
            verbose ? trace : undefined,
          )
          trace(`pregame match extract -> ${preFromMatch ?? 'null'}`)
          if (preFromMatch) {
            const agentId = uuidToLineupAgent(preFromMatch)
            return finish({
              agentId,
              characterUuid: preFromMatch,
              source: 'pregame',
              detail: agentId ? undefined : 'unmapped_uuid',
            })
          }
        }
      } catch (e) {
        trace(`presence match id branch error: ${e instanceof Error ? e.message : String(e)}`)
      }
    }

    trace('--- tryMatchSelfCharacterUuid pregame ---')
    const preCid = await tryMatchSelfCharacterUuid(
      glzHost,
      lock.port,
      auth,
      puuid,
      'pregame',
      clientVersionHint,
      verbose ? trace : undefined,
    )
    trace(`pregame player/match extract -> ${preCid ?? 'null'}`)
    if (preCid) {
      const agentId = uuidToLineupAgent(preCid)
      return finish({
        agentId,
        characterUuid: preCid,
        source: 'pregame',
        detail: agentId ? undefined : 'unmapped_uuid',
      })
    }

    trace('--- tryMatchSelfCharacterUuid core ---')
    const coreCid = await tryMatchSelfCharacterUuid(
      glzHost,
      lock.port,
      auth,
      puuid,
      'core',
      clientVersionHint,
      verbose ? trace : undefined,
    )
    trace(`core player/match extract -> ${coreCid ?? 'null'}`)
    if (coreCid) {
      const agentId = uuidToLineupAgent(coreCid)
      return finish({
        agentId,
        characterUuid: coreCid,
        source: 'coregame',
        detail: agentId ? undefined : 'unmapped_uuid',
      })
    }

    /** WS events often arrive while the above HTTP calls run; give the socket one beat before failing. */
    await new Promise<void>((r) => setTimeout(r, 150))
    const wsAfterHttp = readValorantAgentWsCache(puuid, 120_000)
    trace(`After 150ms delay, ws cache -> ${wsAfterHttp?.characterUuid ?? 'null'}`)
    if (wsAfterHttp?.characterUuid) {
      const agentId = uuidToLineupAgent(wsAfterHttp.characterUuid)
      return finish({
        agentId,
        characterUuid: wsAfterHttp.characterUuid,
        source: 'websocket',
        detail: agentId ? undefined : 'unmapped_uuid',
      })
    }

    if (!selfPrivate) {
      return finish({ agentId: null, characterUuid: null, source: 'none', detail: 'no_presence_private' })
    }

    const hdrOk = Boolean(
      await buildValorantMatchHeaders(lock.port, auth, clientVersionHint, verbose ? trace : undefined),
    )
    trace(`buildValorantMatchHeaders (final check) -> ${hdrOk ? 'ok' : 'fail'}`)
    const detail = [
      'no_character_selected',
      partyId ? 'party_id_ok' : 'party_id_missing',
      partyId ? 'party_char_miss' : 'party_skipped',
      hdrOk ? 'match_hdr_ok' : 'match_hdr_fail',
    ].join(';')

    return finish({
      agentId: null,
      characterUuid: null,
      source: 'none',
      detail,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    trace(`Top-level agent_err: ${msg}`)
    return finish({ agentId: null, characterUuid: null, source: 'none', detail: `agent_err:${msg}` })
  }
}
