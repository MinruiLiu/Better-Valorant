import { app, BrowserWindow, globalShortcut, ipcMain, protocol, screen } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { getAgentFromValorantClient } from './valorantClientAgent'
import { applyHotkeyBindings, loadHotkeyBindings, saveHotkeyBindings } from './hotkeys'
import { getMapFromValorantClient } from './valorantClientMap'
import { DEFAULT_HOTKEY_BINDINGS, mergeHotkeyBindings, type HotkeyBindings } from '../src/lib/globalHotkeys'
import type { OverlayLineupsSnapshot } from '../src/types/overlayLineups'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const isDev = !app.isPackaged
const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173'

let mainWindow: BrowserWindow | null = null
let overlayWindow: BrowserWindow | null = null

let overlayOpacity = 0.92
/** Default ON: fullscreen overlay should not steal clicks from the game / other apps. */
let overlayIgnoreMouse = true

/** Latest map chosen on dashboard (for overlay). */
let lastSelectedMapName: string | null = null

/** Latest overlay agent (for overlay window). */
let lastOverlayAgentName: string | null = null

/** Last synced lineup snapshot from main dashboard (JSON-serializable). */
let lastOverlayLineupsSnapshot: OverlayLineupsSnapshot | null = null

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

/** 当前全局快捷键（与 `userData/app-hotkeys.json` 同步） */
let currentHotkeys: HotkeyBindings = { ...DEFAULT_HOTKEY_BINDINGS }

function handleOverlayToggleHotkey() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  if (overlayWindow.isVisible()) {
    overlayWindow.hide()
  } else {
    overlayWindow.show()
    applyOverlayMousePassthrough()
    raiseOverlayWindow()
    setImmediate(() => raiseOverlayWindow())
  }
}

function handlePassthroughToggleHotkey() {
  overlayIgnoreMouse = !overlayIgnoreMouse
  applyOverlayMousePassthrough()
  broadcastPassthroughSync()
}

const LINEUP_AIM_SCHEME = 'lineup-aim'

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

/** 开发：仓库 `public/assets/uploads`（Vite 可直接访问）；打包：`userData/assets/uploads` */
function lineupAimUploadDir(): string {
  if (app.isPackaged) {
    return path.join(app.getPath('userData'), 'assets', 'uploads')
  }
  return path.resolve(__dirname, '..', 'public', 'assets', 'uploads')
}

function lineupAimDisplayUrl(fileName: string): string {
  if (!app.isPackaged) {
    const base = devServerUrl.replace(/\/$/, '')
    return `${base}/assets/uploads/${encodeURIComponent(fileName)}`
  }
  return `${LINEUP_AIM_SCHEME}://local/${encodeURIComponent(fileName)}`
}

function isSafeAimFileName(name: string): boolean {
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp|gif)$/i.test(name) &&
    !name.includes('..')
  )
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

  ipcMain.on('agent-selection:broadcast', (_event, agentName: string | null) => {
    lastOverlayAgentName = agentName
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    overlayWindow.webContents.send('agent-selection:update', agentName)
  })

  ipcMain.on('overlay-lineups:sync', (_event, payload: unknown) => {
    lastOverlayLineupsSnapshot = payload as OverlayLineupsSnapshot | null
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    overlayWindow.webContents.send('overlay-lineups:update', lastOverlayLineupsSnapshot)
  })

  ipcMain.on('map-selection:broadcast', (_event, mapName: string | null) => {
    lastSelectedMapName = mapName
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    overlayWindow.webContents.send('map-selection:update', mapName)
  })

  ipcMain.handle('overlay:get-selected-map', () => lastSelectedMapName)

  ipcMain.handle('overlay:get-selected-agent', () => lastOverlayAgentName)

  ipcMain.handle('overlay:get-lineups-snapshot', () => lastOverlayLineupsSnapshot)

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

  ipcMain.handle(
    'lineup-aim:save',
    async (_evt, payload: { data: ArrayBuffer; mime: string }): Promise<{ fileName: string; fileUrl: string }> => {
      const dir = lineupAimUploadDir()
      await fs.mkdir(dir, { recursive: true })
      const ext = MIME_TO_EXT[payload.mime] ?? '.png'
      const fileName = `${randomUUID()}${ext}`
      const abs = path.join(dir, fileName)
      await fs.writeFile(abs, Buffer.from(payload.data))
      return { fileName, fileUrl: lineupAimDisplayUrl(fileName) }
    },
  )

  ipcMain.handle('lineup-aim:resolve', async (_evt, fileName: string): Promise<string | null> => {
    if (!isSafeAimFileName(fileName)) return null
    const abs = path.join(lineupAimUploadDir(), fileName)
    try {
      await fs.access(abs)
      return lineupAimDisplayUrl(fileName)
    } catch {
      return null
    }
  })

  ipcMain.handle('hotkeys:get', () => ({ ...currentHotkeys }))

  ipcMain.handle('hotkeys:suspend-for-capture', () => {
    globalShortcut.unregisterAll()
    return { ok: true as const }
  })

  ipcMain.handle('hotkeys:resume-after-capture', () => {
    const res = applyHotkeyBindings(currentHotkeys, {
      onOverlayToggle: handleOverlayToggleHotkey,
      onPassthroughToggle: handlePassthroughToggleHotkey,
    })
    if (!res.ok) {
      console.warn('[Better Valorant] hotkeys:resume-after-capture failed:', res.error)
    }
    return { ok: true as const }
  })

  ipcMain.handle('hotkeys:set', async (_evt, next: unknown) => {
    const prev = { ...currentHotkeys }
    const merged = mergeHotkeyBindings(next)
    const res = applyHotkeyBindings(merged, {
      onOverlayToggle: handleOverlayToggleHotkey,
      onPassthroughToggle: handlePassthroughToggleHotkey,
    })
    if (!res.ok) {
      applyHotkeyBindings(prev, {
        onOverlayToggle: handleOverlayToggleHotkey,
        onPassthroughToggle: handlePassthroughToggleHotkey,
      })
      return res
    }
    currentHotkeys = merged
    await saveHotkeyBindings(merged)
    return { ok: true as const }
  })

  ipcMain.handle('lineup-aim:delete', async (_evt, fileName: string): Promise<boolean> => {
    if (!isSafeAimFileName(fileName)) return false
    const abs = path.join(lineupAimUploadDir(), fileName)
    try {
      await fs.unlink(abs)
      return true
    } catch {
      return false
    }
  })
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: LINEUP_AIM_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
])

app.whenReady().then(() => {
  protocol.registerFileProtocol(LINEUP_AIM_SCHEME, (request, callback) => {
    try {
      const u = new URL(request.url)
      const name = path.basename(decodeURIComponent(u.pathname.replace(/^\//, '')))
      if (!isSafeAimFileName(name)) {
        callback({ error: -2 })
        return
      }
      const abs = path.join(lineupAimUploadDir(), name)
      callback({ path: abs })
    } catch {
      callback({ error: -2 })
    }
  })

  setupIpc()
  createMainWindow()
  createOverlayWindow()

  void (async () => {
    const loaded = await loadHotkeyBindings()
    currentHotkeys = loaded
    const hotkeyHandlers = {
      onOverlayToggle: handleOverlayToggleHotkey,
      onPassthroughToggle: handlePassthroughToggleHotkey,
    }
    let res = applyHotkeyBindings(currentHotkeys, hotkeyHandlers)
    if (!res.ok) {
      console.warn('[Better Valorant]', res.error, '— 回退默认 F2 / F3')
      currentHotkeys = { ...DEFAULT_HOTKEY_BINDINGS }
      res = applyHotkeyBindings(currentHotkeys, hotkeyHandlers)
      if (!res.ok) console.warn('[Better Valorant] 默认快捷键仍注册失败:', res.error)
    }
  })()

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
