import { contextBridge, ipcRenderer } from 'electron'

export type LineupPayload = {
  map: string
  agent: string
  ability: string
  title: string
  instructions: string[]
  image: string
}

export type OverlaySettings = {
  opacity: number
  ignoreMouse: boolean
}

const electronAPI = {
  platform: process.platform,
  setIgnoreMouseEvents: (ignore: boolean) => {
    ipcRenderer.send('overlay:set-ignore-mouse', ignore)
  },
  setOverlayOpacity: (opacity: number) => {
    ipcRenderer.send('overlay:set-opacity', opacity)
  },
  broadcastLineup: (lineup: LineupPayload) => {
    ipcRenderer.send('lineup:broadcast', lineup)
  },
  onLineupUpdate: (callback: (lineup: LineupPayload) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, lineup: LineupPayload) => {
      callback(lineup)
    }
    ipcRenderer.on('lineup:update', listener)
    return () => {
      ipcRenderer.removeListener('lineup:update', listener)
    }
  },
  getOverlaySettings: (): Promise<OverlaySettings> => {
    return ipcRenderer.invoke('overlay:get-settings')
  },
  isOverlayWindow: (): Promise<boolean> => {
    return ipcRenderer.invoke('overlay:is-overlay-window')
  },
  onPassthroughSync: (callback: (ignoreMouse: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, ignoreMouse: boolean) => {
      callback(ignoreMouse)
    }
    ipcRenderer.on('overlay:passthrough-sync', listener)
    return () => {
      ipcRenderer.removeListener('overlay:passthrough-sync', listener)
    }
  },
  broadcastMapSelection: (mapName: string | null) => {
    ipcRenderer.send('map-selection:broadcast', mapName)
  },
  getSelectedMapName: (): Promise<string | null> => {
    return ipcRenderer.invoke('overlay:get-selected-map')
  },
  onMapSelectionUpdate: (callback: (mapName: string | null) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, mapName: string | null) => {
      callback(mapName)
    }
    ipcRenderer.on('map-selection:update', listener)
    return () => {
      ipcRenderer.removeListener('map-selection:update', listener)
    }
  },
  getValorantClientAgent: (opts?: { verbose?: boolean }): Promise<{
    agentId: string | null
    characterUuid: string | null
    source: 'websocket' | 'presence' | 'party' | 'pregame' | 'coregame' | 'none'
    detail?: string
    debug?: string
  }> => {
    return ipcRenderer.invoke('valorant-client:get-agent', opts ?? {})
  },
  getValorantClientMap: (): Promise<{
    mapId: string | null
    assetPath: string | null
    source: 'presence' | 'pregame' | 'none'
    detail?: string
  }> => {
    return ipcRenderer.invoke('valorant-client:get-map')
  },
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)

export type ElectronAPI = typeof electronAPI
