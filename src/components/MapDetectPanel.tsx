import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fetchValorantMapFromClient } from '@/lib/valorantMapDetect'

/** 默认后台静默轮询；勾选后为高频 */
const POLL_SLOW_MS = 5000
const POLL_FAST_MS = 2000

type BridgeSnapshot = {
  clientMap: boolean
  electronShell: boolean
  preloadLite: boolean
}

function readElectronBridge(): BridgeSnapshot {
  if (typeof window === 'undefined') {
    return { clientMap: false, electronShell: false, preloadLite: false }
  }
  const api = window.electronAPI
  return {
    clientMap: typeof api?.getValorantClientMap === 'function',
    electronShell: /electron/i.test(navigator.userAgent),
    preloadLite: typeof api?.platform === 'string',
  }
}

type MapDetectPanelProps = {
  knownMaps: string[]
  currentMap: string | null
  onApplyMap: (map: string) => void
}

export function MapDetectPanel({
  knownMaps,
  currentMap,
  onApplyMap,
}: MapDetectPanelProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastText, setLastText] = useState<string | null>(null)
  const [lastDetected, setLastDetected] = useState<string | null>(null)
  /** 勾选 = 每 2s；未勾选 = 仍每 5s 后台静默读取 */
  const [fastPoll, setFastPoll] = useState(false)
  const [pollTick, setPollTick] = useState(0)
  const [pollBusy, setPollBusy] = useState(false)

  const inFlightRef = useRef(false)
  const currentMapRef = useRef(currentMap)
  const knownMapsRef = useRef(knownMaps)
  const onApplyMapRef = useRef(onApplyMap)

  useEffect(() => {
    currentMapRef.current = currentMap
    knownMapsRef.current = knownMaps
    onApplyMapRef.current = onApplyMap
  })

  const [bridge, setBridge] = useState<BridgeSnapshot>(() => readElectronBridge())

  useLayoutEffect(() => {
    setBridge(readElectronBridge())
  }, [])

  useEffect(() => {
    const id = window.setTimeout(() => setBridge(readElectronBridge()), 50)
    return () => window.clearTimeout(id)
  }, [])

  const canReadClient = bridge.clientMap

  /**
   * quiet: 后台轮询 — 客户端暂时无地图时不显示红字，并清除此前误触的手动错误提示。
   * 手动「刷新地图」勿传 quiet，便于明确报错。
   */
  const applyResult = useCallback(
    (mapId: string | null, rawText: string, opts?: { quiet?: boolean }) => {
      setLastText(rawText.slice(0, 1600))
      if (!mapId) {
        if (opts?.quiet) {
          setError(null)
          return
        }
        setLastDetected(null)
        setError('客户端未返回地图（确认游戏已启动并已登录）。下方为接口说明。')
        return
      }
      setLastDetected(mapId)
      setError(null)
      if (!knownMapsRef.current.includes(mapId)) {
        setError(`客户端返回「${mapId}」，但资料库无该地图 lineup。`)
        return
      }
      if (mapId !== currentMapRef.current) {
        onApplyMapRef.current(mapId)
      }
    },
    [],
  )

  const runDetect = async () => {
    if (!window.electronAPI?.getValorantClientMap) {
      setError('仅在 Electron 桌面版中可用。')
      return
    }

    setBusy(true)
    setError(null)
    setLastText(null)
    setLastDetected(null)

    try {
      const { mapId, rawText } = await fetchValorantMapFromClient()
      applyResult(mapId, rawText)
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
      if (!window.electronAPI?.getValorantClientMap) return
      if (inFlightRef.current) return
      inFlightRef.current = true
      setPollBusy(true)
      try {
        const { mapId, rawText } = await fetchValorantMapFromClient()
        setPollTick((n) => n + 1)
        applyResult(mapId, rawText, { quiet: true })
      } catch {
        /* 静默轮询失败不刷屏 */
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
    const stuckInElectron = bridge.electronShell && !bridge.clientMap

    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-4 py-3 text-sm">
        <p className="text-xs uppercase tracking-wider text-valorant-muted">地图同步</p>

        {inBrowserTab && (
          <>
            <p className="mt-2 text-slate-100">
              当前页面运行在<strong className="text-amber-200">普通浏览器</strong>
              ，没有读取无畏契约本地客户端的接口。
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              请使用标题为「Better Valorant」的<strong>独立桌面窗口</strong>。
            </p>
          </>
        )}

        {stuckInElectron && (
          <>
            <p className="mt-2 text-slate-100">
              已识别为 Electron，但未暴露 <code className="font-mono text-[11px]">getValorantClientMap</code>
              。请完全退出应用后重新运行；若仍不行，在项目根目录执行{' '}
              <code className="rounded bg-black/40 px-1 font-mono text-valorant-glow">
                npm run build:vite
              </code>{' '}
              再试。
            </p>
            {!bridge.preloadLite && (
              <p className="mt-2 text-xs text-red-300/80">
                未检测到 preload，请确认主进程已加载 <code className="font-mono">preload.cjs</code>。
              </p>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-valorant-border bg-black/25 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-valorant-muted">地图同步</p>
          <p className="mt-0.5 text-slate-200">
            默认每 {POLL_SLOW_MS / 1000}s 自动读取客户端；无需勾选。需要更频繁时可开启「高频」。
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runDetect()}
          className="rounded-lg bg-valorant-accent px-4 py-2 text-sm font-semibold text-white shadow-valorant transition hover:brightness-110 disabled:opacity-50"
        >
          {busy ? '读取中…' : '刷新地图'}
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
          ：未勾选时仍为每 {POLL_SLOW_MS / 1000}s 自动读取（失败不弹红字，可展开下方详情）。
        </span>
      </label>

      <p className="mt-2 text-[11px] text-valorant-muted">
        自动 #{pollTick}
        {pollBusy ? ' · …' : ''}
      </p>

      {lastDetected && !error && (
        <p className="mt-2 text-xs text-valorant-glow">检测到地图：{lastDetected}</p>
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
