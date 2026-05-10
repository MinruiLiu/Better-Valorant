/** Agent id from Riot local client APIs (presence / pregame CharacterID). */

export type AgentDetectResult = {
  agentId: string | null
  rawText: string
  /** Full HTTP/WS trace when `verbose` was used. */
  debug?: string
}

export async function fetchValorantAgentFromClient(opts?: { verbose?: boolean }): Promise<AgentDetectResult> {
  const api = window.electronAPI
  if (!api?.getValorantClientAgent) {
    return { agentId: null, rawText: '[client] 无 Electron API（请用桌面应用运行）' }
  }
  try {
    const r = await api.getValorantClientAgent(opts)
    const debug = r.debug
    if (r.agentId) {
      const bits = [`agent=${r.agentId}`, `src=${r.source ?? '?'}`, `uuid=${r.characterUuid ?? '?'}`]
      if (r.detail) bits.push(`detail=${r.detail}`)
      return { agentId: r.agentId, rawText: `[client] ${bits.join(' ')}`, debug }
    }
    const parts = [`detail=${r.detail ?? 'unknown'}`]
    if (r.characterUuid) parts.push(`uuid=${r.characterUuid}`)
    return {
      agentId: null,
      rawText: `[client] 未解析特工（${parts.join(' ')}）`,
      debug,
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { agentId: null, rawText: `[client] 请求失败：${msg}` }
  }
}
