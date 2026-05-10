/// <reference types="vite/client" />

export type LineupPayload = {
  map: string
  agent: string
  ability: string
  title: string
  instructions: string[]
  image: string
}

declare global {
  interface Window {
    electronAPI?: {
      platform: string
      setIgnoreMouseEvents: (ignore: boolean) => void
      setOverlayOpacity: (opacity: number) => void
      broadcastLineup: (lineup: LineupPayload) => void
      onLineupUpdate: (callback: (lineup: LineupPayload) => void) => () => void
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
    }
  }
}

export {}
