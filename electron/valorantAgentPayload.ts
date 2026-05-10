/**
 * Shared JSON walks for CharacterID / agent UUID (presence blobs, party JSON, WebSocket events).
 */
import { AGENT_UUID_TO_DISPLAY_NAME } from './agentUuidTable'

export const CHARACTER_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const COMPACT_UUID_RE = /^[0-9a-f]{32}$/i

export function puuidCompact(p: string): string {
  return p.replace(/-/g, '').toLowerCase()
}

export function puuidEquals(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false
  return puuidCompact(a) === puuidCompact(b)
}

export function normalizeCharacterUuidString(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  if (CHARACTER_UUID_RE.test(t)) return t.toLowerCase()
  if (COMPACT_UUID_RE.test(t)) {
    const dashed = `${t.slice(0, 8)}-${t.slice(8, 12)}-${t.slice(12, 16)}-${t.slice(16, 20)}-${t.slice(20, 32)}`.toLowerCase()
    if (CHARACTER_UUID_RE.test(dashed)) return dashed
  }
  return null
}

function subjectKeysForSelfMatch(o: Record<string, unknown>): string | undefined {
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

function characterUuidFromPresenceRoot(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const o = data as Record<string, unknown>
  for (const key of [
    'CharacterID',
    'characterId',
    'CharacterId',
    'character_id',
    'CharacterUUID',
    'characterUUID',
    'SelectedCharacterID',
    'selectedCharacterID',
    'SelectedAgentID',
    'selectedAgentID',
    'LockedCharacterID',
    'lockedCharacterID',
    'AgentID',
    'agentId',
  ]) {
    const u = normalizeCharacterUuidString(o[key] as string | undefined)
    if (u) return u
  }
  for (const [k, v] of Object.entries(o)) {
    if (typeof v !== 'string') continue
    if (!/character|agent|selected|lock|playable/i.test(k)) continue
    const u = normalizeCharacterUuidString(v)
    if (u) return u
  }
  return null
}

function findKnownAgentUuidUnderSelfSubjectNodes(
  obj: unknown,
  selfPuuid: string,
  depth = 0,
): string | null {
  if (depth > 28) return null
  const norm = puuidCompact(selfPuuid)

  const scanSubtreeForTableUuid = (root: unknown, d = 0): string | null => {
    if (d > 22) return null
    if (typeof root === 'string') {
      const u = normalizeCharacterUuidString(root)
      return u && AGENT_UUID_TO_DISPLAY_NAME[u] ? u : null
    }
    if (Array.isArray(root)) {
      for (const x of root) {
        const r = scanSubtreeForTableUuid(x, d + 1)
        if (r) return r
      }
      return null
    }
    if (root && typeof root === 'object') {
      for (const v of Object.values(root)) {
        const r = scanSubtreeForTableUuid(v, d + 1)
        if (r) return r
      }
    }
    return null
  }

  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const o = obj as Record<string, unknown>
    const sub = subjectKeysForSelfMatch(o)
    if (typeof sub === 'string' && puuidCompact(sub) === norm) {
      const hit = scanSubtreeForTableUuid(o, 0)
      if (hit) return hit
    }
    for (const v of Object.values(o)) {
      const r = findKnownAgentUuidUnderSelfSubjectNodes(v, selfPuuid, depth + 1)
      if (r) return r
    }
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const r = findKnownAgentUuidUnderSelfSubjectNodes(item, selfPuuid, depth + 1)
      if (r) return r
    }
  }
  return null
}

/**
 * Rich presence `packedData` lists the local player under `activity.actors` as
 * `social_actor_{CharacterID}` (same UUID as `CharacterID` in party/pregame payloads).
 */
function findKnownAgentUuidFromSocialActorStrings(obj: unknown, depth = 0): string | null {
  if (depth > 28) return null
  if (typeof obj === 'string') {
    const m = /^social_actor_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(
      obj.trim(),
    )
    if (!m) return null
    const u = normalizeCharacterUuidString(m[1])
    return u && AGENT_UUID_TO_DISPLAY_NAME[u] ? u : null
  }
  if (Array.isArray(obj)) {
    for (const x of obj) {
      const r = findKnownAgentUuidFromSocialActorStrings(x, depth + 1)
      if (r) return r
    }
    return null
  }
  if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) {
      const r = findKnownAgentUuidFromSocialActorStrings(v, depth + 1)
      if (r) return r
    }
  }
  return null
}

function findSoleKnownAgentUuidInTree(obj: unknown, depth = 0): string | null {
  if (depth > 28) return null
  const found = new Set<string>()
  const walk = (x: unknown, d: number): void => {
    if (d > 26) return
    if (typeof x === 'string') {
      const u = normalizeCharacterUuidString(x)
      if (u && AGENT_UUID_TO_DISPLAY_NAME[u]) found.add(u)
      return
    }
    if (Array.isArray(x)) {
      for (const y of x) walk(y, d + 1)
      return
    }
    if (x && typeof x === 'object') {
      for (const v of Object.values(x)) walk(v, d + 1)
    }
  }
  walk(obj, 0)
  if (found.size === 1) return [...found][0] ?? null
  return null
}

function findSelfCharacterIdInObject(obj: unknown, selfPuuid: string, depth = 0): string | null {
  if (depth > 28) return null
  const norm = puuidCompact(selfPuuid)

  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const o = obj as Record<string, unknown>
    const sub = subjectKeysForSelfMatch(o)
    if (typeof sub === 'string' && puuidCompact(sub) === norm) {
      for (const key of [
        'CharacterID',
        'characterId',
        'CharacterId',
        'character_id',
        'CharacterUUID',
        'characterUUID',
        'SelectedCharacterID',
        'selectedCharacterID',
        'LockedCharacterID',
        'lockedCharacterID',
        'AgentID',
        'agentId',
      ]) {
        const direct = normalizeCharacterUuidString(o[key] as string | undefined)
        if (direct) return direct
      }
      for (const v of Object.values(o)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue
        const nested = v as Record<string, unknown>
        for (const key of ['CharacterID', 'characterId', 'CharacterId', 'CharacterUUID', 'characterUUID']) {
          const u = normalizeCharacterUuidString(nested[key] as string | undefined)
          if (u) return u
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

/** Same resolution order as decoded presence `private` (already-decoded JSON). */
function extractDecodedJson(data: unknown, selfPuuid: string): string | null {
  const root = characterUuidFromPresenceRoot(data)
  if (root) return root
  const fromSocialActor = findKnownAgentUuidFromSocialActorStrings(data, 0)
  if (fromSocialActor) return fromSocialActor
  const underSelf = findKnownAgentUuidUnderSelfSubjectNodes(data, selfPuuid)
  if (underSelf) return underSelf
  const legacy = findSelfCharacterIdInObject(data, selfPuuid)
  if (legacy) return legacy
  return findSoleKnownAgentUuidInTree(data)
}

/** WS / REST sometimes nests `private` as base64 JSON (same as chat presence row). */
function extractFromNestedPrivateB64(obj: unknown, selfPuuid: string, depth = 0): string | null {
  if (depth > 22) return null
  if (!obj || typeof obj !== 'object') return null
  if (Array.isArray(obj)) {
    for (const x of obj) {
      const r = extractFromNestedPrivateB64(x, selfPuuid, depth + 1)
      if (r) return r
    }
    return null
  }
  const o = obj as Record<string, unknown>
  const priv = o.private ?? o.Private
  if (typeof priv === 'string' && priv.length > 16) {
    try {
      const decoded = JSON.parse(Buffer.from(priv, 'base64').toString('utf8')) as unknown
      const h = extractDecodedJson(decoded, selfPuuid)
      if (h) return h
    } catch {
      /* not base64 json */
    }
  }
  for (const v of Object.values(o)) {
    const r = extractFromNestedPrivateB64(v, selfPuuid, depth + 1)
    if (r) return r
  }
  return null
}

export function extractCharacterUuidFromClientJsonTree(data: unknown, selfPuuid: string): string | null {
  const direct = extractDecodedJson(data, selfPuuid)
  if (direct) return direct
  return extractFromNestedPrivateB64(data, selfPuuid, 0)
}
