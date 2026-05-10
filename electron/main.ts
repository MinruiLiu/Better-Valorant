import { app, BrowserWindow, globalShortcut, ipcMain, screen } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { getAgentFromValorantClient } from './valorantClientAgent'
import { getMapFromValorantClient } from './valorantClientMap'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const isDev = !app.isPackaged
const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173'

let mainWindow: BrowserWindow | null = null
let overlayWindow: BrowserWindow | null = null

let overlayOpacity = 0.92
/** Default ON: fullscreen overlay should not steal clicks from the game / other apps. */
let overlayIgnoreMouse = true

/** Latest map chosen on dashboard (for overlay label). */
let lastSelectedMapName: string | null = null

export type LineupPayload = {
  map: string
  agent: string
  ability: string
  title: string
  instructions: string[]
  image: string
}

function fileUrlWithHash(filePath: string, route: string): string {
  const url = pathToFileURL(filePath)
  url.hash = route.startsWith('#') ? route : `#${route}`
  return url.href
}

function resolveRendererUrl(route: string): string {
  const normalized = route.startsWith('/') ? route : `/${route}`
  if (isDev) {
    return `${devServerUrl}#${normalized}`
  }
  const indexHtml = path.join(__dirname, '../dist/index.html')
  return fileUrlWithHash(indexHtml, normalized)
}

function applyOverlayMousePassthrough() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  overlayWindow.setIgnoreMouseEvents(overlayIgnoreMouse, { forward: true })
}

/**
 * Fullscreen exclusive games often steal Z-order; refresh top-most after show.
 * See: https://www.electronjs.org/docs/latest/api/browser-window#winmovetop-macos-windows
 */
function raiseOverlayWindow() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.moveTop()
}

function preloadAbsolutePath(): string {
  return path.join(__dirname, 'preload.cjs')
}

function createMainWindow() {
  const preloadPath = preloadAbsolutePath()
  if (!existsSync(preloadPath)) {
    console.error('[Better Valorant] Preload script missing:', preloadPath)
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0f1923',
    title: 'Better Valorant',
    webPreferences: {
      preload: preloadAbsolutePath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    show: false,
  })

  void mainWindow.loadURL(resolveRendererUrl('/'))

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.destroy()
    }
  })
}

function createOverlayWindow() {
  const { width, height } = screen.getPrimaryDisplay().bounds

  overlayWindow = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: true,
    maximizable: false,
    minimizable: false,
    fullscreen: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadAbsolutePath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    show: false,
  })

  overlayWindow.setOpacity(overlayOpacity)
  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  void overlayWindow.loadURL(resolveRendererUrl('/overlay'))

  overlayWindow.once('ready-to-show', () => {
    applyOverlayMousePassthrough()
    raiseOverlayWindow()
  })

  overlayWindow.on('show', () => {
    applyOverlayMousePassthrough()
    raiseOverlayWindow()
    setImmediate(() => raiseOverlayWindow())
  })

  overlayWindow.on('closed', () => {
    overlayWindow = null
  })
}

function broadcastPassthroughSync() {
  const locked = overlayIgnoreMouse
  mainWindow?.webContents.send('overlay:passthrough-sync', locked)
  overlayWindow?.webContents.send('overlay:passthrough-sync', locked)
}

function registerGlobalShortcuts() {
  const ok = globalShortcut.register('F2', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    if (overlayWindow.isVisible()) {
      overlayWindow.hide()
    } else {
      overlayWindow.show()
      applyOverlayMousePassthrough()
      raiseOverlayWindow()
      setImmediate(() => raiseOverlayWindow())
    }
  })
  if (!ok) {
    console.warn('[Better Valorant] F2 hotkey could not be registered')
  }

  const okF3 = globalShortcut.register('F3', () => {
    overlayIgnoreMouse = !overlayIgnoreMouse
    applyOverlayMousePassthrough()
    broadcastPassthroughSync()
  })
  if (!okF3) {
    console.warn('[Better Valorant] F3 hotkey could not be registered')
  }
}

function setupIpc() {
  ipcMain.on('overlay:set-ignore-mouse', (_event, ignore: boolean) => {
    overlayIgnoreMouse = Boolean(ignore)
    applyOverlayMousePassthrough()
    broadcastPassthroughSync()
  })

  ipcMain.on('overlay:set-opacity', (_event, opacity: number) => {
    const next =
      typeof opacity === 'number' && !Number.isNaN(opacity)
        ? Math.min(1, Math.max(0.15, opacity))
        : overlayOpacity
    overlayOpacity = next
    overlayWindow?.setOpacity(overlayOpacity)
  })

  ipcMain.on('lineup:broadcast', (_event, lineup: LineupPayload) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    overlayWindow.webContents.send('lineup:update', lineup)
  })

  ipcMain.on('map-selection:broadcast', (_event, mapName: string | null) => {
    lastSelectedMapName = mapName
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    overlayWindow.webContents.send('map-selection:update', mapName)
  })

  ipcMain.handle('overlay:get-selected-map', () => lastSelectedMapName)

  ipcMain.handle('overlay:get-settings', () => ({
    opacity: overlayOpacity,
    ignoreMouse: overlayIgnoreMouse,
  }))

  ipcMain.handle('overlay:is-overlay-window', (event) => {
    return event.sender === overlayWindow?.webContents
  })

  ipcMain.handle('valorant-client:get-map', async () => getMapFromValorantClient())
  ipcMain.handle('valorant-client:get-agent', async (_evt, opts?: { verbose?: boolean }) =>
    getAgentFromValorantClient(opts),
  )
}

app.whenReady().then(() => {
  setupIpc()
  createMainWindow()
  createOverlayWindow()
  registerGlobalShortcuts()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
