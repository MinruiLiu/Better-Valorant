/** 与 `scripts/gen-agent-uuid-table.mjs` 一致 */
export const VALORANT_API_PLAYABLE_AGENTS_URL =
  'https://valorant-api.com/v1/agents?isPlayableCharacter=true' as const

type AgentsApiJson = {
  data?: { displayName?: string | null }[]
}

export async function fetchPlayableAgentDisplayNames(signal?: AbortSignal): Promise<string[]> {
  const res = await fetch(VALORANT_API_PLAYABLE_AGENTS_URL, { signal })
  if (!res.ok) throw new Error(`valorant-api agents: HTTP ${res.status}`)
  const j = (await res.json()) as AgentsApiJson
  if (!Array.isArray(j.data)) throw new Error('valorant-api agents: missing data array')
  const names = j.data
    .map((a) => String(a.displayName ?? '').trim())
    .filter(Boolean)
  return [...new Set(names)].sort((a, b) => a.localeCompare(b))
}
