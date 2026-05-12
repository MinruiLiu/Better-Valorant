import { contextBridge, ipcRenderer } from 'electron'

import type { HotkeyBindings } from '../src/lib/globalHotkeys'
import type { OverlayLineupsSnapshot } from '../src/types/overlayLineups'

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
  broadcastAgentSelection: (agentName: string | null) => {
    ipcRenderer.send('agent-selection:broadcast', agentName)
  },
  broadcastOverlayLineups: (payload: OverlayLineupsSnapshot | null) => {
    ipcRenderer.send('overlay-lineups:sync', payload)
  },
  getOverlayLineupsSnapshot: (): Promise<OverlayLineupsSnapshot | null> =>
    ipcRenderer.invoke('overlay:get-lineups-snapshot'),
  onOverlayLineupsUpdate: (callback: (payload: OverlayLineupsSnapshot | null) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: OverlayLineupsSnapshot | null) => {
      callback(payload)
    }
    ipcRenderer.on('overlay-lineups:update', listener)
    return () => {
      ipcRenderer.removeListener('overlay-lineups:update', listener)
    }
  },
  getSelectedAgentName: (): Promise<string | null> => ipcRenderer.invoke('overlay:get-selected-agent'),
  onAgentSelectionUpdate: (callback: (agentName: string | null) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, agentName: string | null) => {
      callback(agentName)
    }
    ipcRenderer.on('agent-selection:update', listener)
    return () => {
      ipcRenderer.removeListener('agent-selection:update', listener)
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
  saveLineupAimImage: (payload: { data: ArrayBuffer; mime: string }) => {
    return ipcRenderer.invoke('lineup-aim:save', payload) as Promise<{ fileName: string; fileUrl: string }>
  },
  resolveLineupAimImage: (fileName: string) => {
    return ipcRenderer.invoke('lineup-aim:resolve', fileName) as Promise<string | null>
  },
  deleteLineupAimImage: (fileName: string) => {
    return ipcRenderer.invoke('lineup-aim:delete', fileName) as Promise<boolean>
  },
  getGlobalHotkeys: (): Promise<HotkeyBindings> => ipcRenderer.invoke('hotkeys:get'),
  suspendHotkeysForCapture: (): Promise<{ ok: true }> => ipcRenderer.invoke('hotkeys:suspend-for-capture'),
  resumeHotkeysAfterCapture: (): Promise<{ ok: true }> => ipcRenderer.invoke('hotkeys:resume-after-capture'),
  setGlobalHotkeys: (bindings: HotkeyBindings) =>
    ipcRenderer.invoke('hotkeys:set', bindings) as Promise<{ ok: true } | { ok: false; error: string }>,
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)

export type ElectronAPI = typeof electronAPI
