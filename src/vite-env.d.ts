/// <reference types="vite/client" />

declare global {
  interface Window {
    electronAPI?: {
      platform: string
      setIgnoreMouseEvents: (ignore: boolean) => void
      setOverlayOpacity: (opacity: number) => void
      broadcastAgentSelection: (agentName: string | null) => void
      broadcastOverlayLineups: (payload: import('@/types/overlayLineups').OverlayLineupsSnapshot | null) => void
      getOverlayLineupsSnapshot: () => Promise<import('@/types/overlayLineups').OverlayLineupsSnapshot | null>
      onOverlayLineupsUpdate: (
        callback: (payload: import('@/types/overlayLineups').OverlayLineupsSnapshot | null) => void,
      ) => () => void
      getSelectedAgentName: () => Promise<string | null>
      onAgentSelectionUpdate: (callback: (agentName: string | null) => void) => () => void
      getOverlaySettings: () => Promise<{ opacity: number; ignoreMouse: boolean }>
      isOverlayWindow: () => Promise<boolean>
      onPassthroughSync: (callback: (ignoreMouse: boolean) => void) => () => void
      broadcastMapSelection: (mapName: string | null) => void
      getSelectedMapName: () => Promise<string | null>
      onMapSelectionUpdate: (callback: (mapName: string | null) => void) => () => void
      getValorantClientAgent: (opts?: { verbose?: boolean }) => Promise<{
        agentId: string | null
        characterUuid: string | null
        source: 'websocket' | 'presence' | 'party' | 'pregame' | 'coregame' | 'none'
        detail?: string
        debug?: string
      }>
      getValorantClientMap: () => Promise<{
        mapId: string | null
        assetPath: string | null
        source: 'presence' | 'pregame' | 'none'
        detail?: string
      }>
      saveLineupAimImage: (payload: { data: ArrayBuffer; mime: string }) => Promise<{ fileName: string; fileUrl: string }>
      resolveLineupAimImage: (fileName: string) => Promise<string | null>
      deleteLineupAimImage: (fileName: string) => Promise<boolean>
      getGlobalHotkeys: () => Promise<import('@/lib/globalHotkeys').HotkeyBindings>
      suspendHotkeysForCapture: () => Promise<{ ok: true }>
      resumeHotkeysAfterCapture: () => Promise<{ ok: true }>
      setGlobalHotkeys: (
        bindings: import('@/lib/globalHotkeys').HotkeyBindings,
      ) => Promise<{ ok: true } | { ok: false; error: string }>
    }
  }
}

export {}
