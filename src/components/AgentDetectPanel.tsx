import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fetchValorantAgentFromClient } from '@/lib/valorantAgentDetect'

const POLL_SLOW_MS = 5000
const POLL_FAST_MS = 3000

type BridgeSnapshot = {
  clientAgent: boolean
  electronShell: boolean
  preloadLite: boolean
}

function readElectronBridge(): BridgeSnapshot {
  if (typeof window === 'undefined') {
    return { clientAgent: false, electronShell: false, preloadLite: false }
  }
  const api = window.electronAPI
  return {
    clientAgent: typeof api?.getValorantClientAgent === 'function',
    electronShell: /electron/i.test(navigator.userAgent),
    preloadLite: typeof api?.platform === 'string',
  }
}

type AgentDetectPanelProps = {
  knownAgents: string[]
  currentMap: string | null
  currentAgent: string | null
  onApplyAgent: (agent: string) => void
}

export function AgentDetectPanel({
  knownAgents,
  currentMap,
  currentAgent,
  onApplyAgent,
}: AgentDetectPanelProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastText, setLastText] = useState<string | null>(null)
  const [lastDetected, setLastDetected] = useState<string | null>(null)
  const [fastPoll, setFastPoll] = useState(false)
  const [pollTick, setPollTick] = useState(0)
  const [pollBusy, setPollBusy] = useState(false)

  const inFlightRef = useRef(false)
  const currentMapRef = useRef(currentMap)
  const knownAgentsRef = useRef(knownAgents)
  const currentAgentRef = useRef(currentAgent)
  const onApplyAgentRef = useRef(onApplyAgent)

  useEffect(() => {
    currentMapRef.current = currentMap
    knownAgentsRef.current = knownAgents
    currentAgentRef.current = currentAgent
    onApplyAgentRef.current = onApplyAgent
  })

  const [bridge, setBridge] = useState<BridgeSnapshot>(() => readElectronBridge())

  useLayoutEffect(() => {
    setBridge(readElectronBridge())
  }, [])

  useEffect(() => {
    const id = window.setTimeout(() => setBridge(readElectronBridge()), 50)
    return () => window.clearTimeout(id)
  }, [])

  const canReadClient = bridge.clientAgent

  const applyResult = useCallback(
    (agentId: string | null, rawText: string, opts?: { quiet?: boolean }) => {
      setLastText(rawText.slice(0, 1600))

      if (!currentMapRef.current) {
        setLastDetected(agentId)
        if (opts?.quiet) {
          setError(null)
          return
        }
        setError('请先选择或同步地图，才能把特工写入当前 lineup（仍可查看下方客户端详情）。')
        return
      }

      if (!agentId) {
        if (opts?.quiet) {
          setError(null)
          return
        }
        setLastDetected(null)
        setError(
          '未从客户端解析到所选特工（请在选人界面 / 排队中有选人后再试；已进入对局时可能没有 pregame 数据）。',
        )
        return
      }

      setLastDetected(agentId)

      if (!knownAgentsRef.current.includes(agentId)) {
        setError(`客户端返回「${agentId}」，但当前地图的资料库无该特工 lineup。`)
        return
      }

      setError(null)

      if (agentId !== currentAgentRef.current) {
        onApplyAgentRef.current(agentId)
      }
    },
    [],
  )

  const runDetect = async () => {
    if (!window.electronAPI?.getValorantClientAgent) {
      setError('仅在 Electron 桌面版中可用。')
      return
    }

    setBusy(true)
    setError(null)
    setLastText(null)
    setLastDetected(null)

    try {
      const { agentId, rawText } = await fetchValorantAgentFromClient()
      applyResult(agentId, rawText)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg || '读取失败')
    } finally {
      setBusy(false)
    }
  }

  const pollMs = fastPoll ? POLL_FAST_MS : POLL_SLOW_MS

  useEffect(() => {
    if (!canReadClient) return

    const tick = async () => {
      if (!window.electronAPI?.getValorantClientAgent) return
      if (inFlightRef.current) return
      inFlightRef.current = true
      setPollBusy(true)
      try {
        const { agentId, rawText } = await fetchValorantAgentFromClient()
        setPollTick((n) => n + 1)
        applyResult(agentId, rawText, { quiet: true })
      } catch {
        /* 静默 */
      } finally {
        inFlightRef.current = false
        setPollBusy(false)
      }
    }

    void tick()
    const id = window.setInterval(() => {
      void tick()
    }, pollMs)

    return () => window.clearInterval(id)
  }, [canReadClient, pollMs, applyResult])

  if (!canReadClient) {
    const inBrowserTab = !bridge.electronShell
    const stuckInElectron = bridge.electronShell && !bridge.clientAgent

    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-4 py-3 text-sm">
        <p className="text-xs uppercase tracking-wider text-valorant-muted">特工同步</p>

        {inBrowserTab && (
          <p className="mt-2 text-slate-100">
            当前页面运行在<strong className="text-amber-200">普通浏览器</strong>
            ，无法读取本地客户端中的所选特工。
          </p>
        )}

        {stuckInElectron && (
          <p className="mt-2 text-slate-100">
            未暴露 <code className="font-mono text-[11px]">getValorantClientAgent</code>
            ，请重新构建并重启应用。
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-valorant-border bg-black/25 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-valorant-muted">特工同步</p>
          <p className="mt-0.5 text-slate-200">
            默认每 {POLL_SLOW_MS / 1000}s 自动读取所选特工；勾选可改为每 {POLL_FAST_MS / 1000}s。
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runDetect()}
          className="rounded-lg bg-valorant-accent px-4 py-2 text-sm font-semibold text-white shadow-valorant transition hover:brightness-110 disabled:opacity-50"
        >
          {busy ? '读取中…' : '刷新特工'}
        </button>
      </div>

      <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-valorant-border/80 bg-black/30 px-3 py-2.5">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 rounded border-valorant-border bg-black text-valorant-accent"
          checked={fastPoll}
          onChange={(e) => setFastPoll(e.target.checked)}
        />
        <span className="text-xs leading-relaxed text-slate-300">
          <span className="font-semibold text-white">高频同步（每 {POLL_FAST_MS / 1000}s）</span>
          ：未勾选时每 {POLL_SLOW_MS / 1000}s 仍会自动读取（临时无数据不弹红字）。
        </span>
      </label>

      <p className="mt-2 text-[11px] text-valorant-muted">
        自动 #{pollTick}
        {pollBusy ? ' · …' : ''}
      </p>

      {lastDetected && !error && (
        <p className="mt-2 text-xs text-valorant-glow">检测到特工：{lastDetected}</p>
      )}

      {error && <p className="mt-2 text-xs text-red-300/90">{error}</p>}

      {lastText && (
        <details className="mt-2 text-xs text-valorant-muted">
          <summary className="cursor-pointer select-none text-slate-400">客户端详情</summary>
          <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-black/40 p-2 font-mono text-[11px]">
            {lastText}
          </pre>
        </details>
      )}
    </div>
  )
}
