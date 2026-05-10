/**
 * Local Riot client WebSocket: subscribe to OnJsonApiEvent and cache CharacterID / agent UUID.
 * More reliable than party REST during agent-select when party JSON omits roster fields.
 */
import WebSocket from 'ws'

import { extractCharacterUuidFromClientJsonTree } from './valorantAgentPayload'

let ws: WebSocket | null = null
let connectGeneration = 0
/** Port the active `ws` was opened against (lockfile port can change on Riot restart). */
let connectedPort = ''
let lastPort = ''
let lastPassword = ''
let lastPuuid = ''
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let backoffMs = 1500

let cache: { characterUuid: string; ts: number } | null = null

const WS_RING_MAX = 24
const wsRing: string[] = []

function wsRingPush(line: string): void {
  wsRing.push(`[${new Date().toISOString()}] ${line}`)
  if (wsRing.length > WS_RING_MAX) wsRing.splice(0, wsRing.length - WS_RING_MAX)
}

/** For diagnostics: recent WS lifecycle + raw frames (truncated). */
export function getValorantAgentWsDebugBlock(): string {
  const rs = ws?.readyState
  const rsName =
    rs === WebSocket.CONNECTING ? 'CONNECTING' : rs === WebSocket.OPEN ? 'OPEN' : rs === WebSocket.CLOSING ? 'CLOSING' : rs === WebSocket.CLOSED ? 'CLOSED' : 'null'
  const head = [
    `connectedPort=${connectedPort || 'n/a'}`,
    `lastPort=${lastPort || 'n/a'}`,
    `lastPuuid_set=${lastPuuid ? 'yes' : 'no'}`,
    `readyState=${rsName}`,
    `cache=${cache ? `${cache.characterUuid} ageMs=${Date.now() - cache.ts}` : 'none'}`,
  ].join(' | ')
  if (wsRing.length === 0) return `${head}\n(ws ring empty)`
  return `${head}\n${wsRing.join('\n')}`
}

function clearReconnectTimer(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

function scheduleReconnect(): void {
  if (reconnectTimer || !lastPort || !lastPassword) return
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    openSocketIfNeeded()
  }, backoffMs)
  backoffMs = Math.min(Math.floor(backoffMs * 1.6), WS_MAX_BACKOFF_MS)
}

function teardownSocket(): void {
  connectGeneration++
  clearReconnectTimer()
  connectedPort = ''
  if (ws) {
    try {
      ws.removeAllListeners()
      ws.close()
    } catch {
      /* ignore */
    }
    ws = null
  }
}

function ingestOneJsonValue(parsed: unknown): void {
  if (!lastPuuid) return
  const tryExtract = (chunk: unknown): string | null =>
    extractCharacterUuidFromClientJsonTree(chunk, lastPuuid)

  let hit: string | null = null
  if (Array.isArray(parsed) && parsed[1] === 'OnJsonApiEvent' && parsed.length >= 3) {
    const envelope = parsed[2]
    hit = tryExtract(envelope)
    if (!hit && envelope && typeof envelope === 'object' && !Array.isArray(envelope)) {
      const ev = envelope as Record<string, unknown>
      if (ev.data !== undefined) hit = tryExtract(ev.data)
      if (!hit && ev.args !== undefined) hit = tryExtract(ev.args)
    }
  }
  if (!hit) hit = tryExtract(parsed)
  if (hit) {
    cache = { characterUuid: hit, ts: Date.now() }
    backoffMs = 1500
  }
}

function ingestWsText(text: string): void {
  const trimmed = text.trim()
  if (!trimmed) return
  const lines = trimmed.includes('\n')
    ? trimmed.split('\n').map((l) => l.trim()).filter(Boolean)
    : [trimmed]
  for (const line of lines) {
    try {
      ingestOneJsonValue(JSON.parse(line))
    } catch {
      /* ignore line */
    }
  }
}

function openSocketIfNeeded(): void {
  if (!lastPort || !lastPassword) return
  if (ws?.readyState === WebSocket.OPEN && connectedPort === lastPort) {
    try {
      ws.send('[5, "OnJsonApiEvent"]')
      ws.send('[5, "OnJsonApiEvent_chat_v4_presences"]')
    } catch {
      /* ignore */
    }
    return
  }
  if (ws?.readyState === WebSocket.CONNECTING && connectedPort === lastPort) return

  teardownSocket()
  const gen = connectGeneration
  /** Riot docs: `wss://riot:{password}@127.0.0.1:{port}` (userinfo often works when Basic on WS upgrade does not). */
  const url = `wss://riot:${encodeURIComponent(lastPassword)}@127.0.0.1:${lastPort}`
  const socket = new WebSocket(url, {
    rejectUnauthorized: false,
  })
  ws = socket
  connectedPort = lastPort

  socket.on('open', () => {
    if (gen !== connectGeneration) return
    backoffMs = 1500
    wsRingPush('socket open → subscribe OnJsonApiEvent + chat_v4_presences')
    try {
      socket.send('[5, "OnJsonApiEvent"]')
      socket.send('[5, "OnJsonApiEvent_chat_v4_presences"]')
    } catch {
      /* ignore */
    }
  })

  socket.on('message', (data, isBinary) => {
    if (isBinary || !lastPuuid) return
    const text = Buffer.isBuffer(data) ? data.toString('utf8') : String(data)
    const prev = text.length > 4500 ? `${text.slice(0, 4500)}…[total ${text.length} chars]` : text
    wsRingPush(`message: ${prev}`)
    ingestWsText(text)
  })

  socket.on('close', (code, reason) => {
    wsRingPush(`close code=${code} reason=${reason?.toString?.() ?? ''}`)
    if (ws === socket) ws = null
    if (gen !== connectGeneration) return
    scheduleReconnect()
  })

  socket.on('error', (err) => {
    wsRingPush(`error: ${err instanceof Error ? err.message : String(err)}`)
  })
}

/**
 * Keep a background WS to 127.0.0.1 lockfile port; safe to call on every agent poll.
 */
export function touchValorantAgentWs(port: string, password: string, puuid: string): void {
  lastPuuid = puuid
  lastPort = port
  lastPassword = password
  openSocketIfNeeded()
}

export function readValorantAgentWsCache(
  _selfPuuid: string,
  maxAgeMs: number,
): { characterUuid: string } | null {
  if (!cache) return null
  if (Date.now() - cache.ts > maxAgeMs) return null
  return { characterUuid: cache.characterUuid }
}

export function stopValorantAgentWs(): void {
  lastPort = ''
  lastPassword = ''
  lastPuuid = ''
  cache = null
  teardownSocket()
}
