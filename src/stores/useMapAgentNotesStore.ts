import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type {
  LineupPinSize,
  LineupPositionPin,
  LineupStarColor,
  MapAgentLineupEntry,
  MapAgentLineupSide,
  MapAgentLineupSite,
  MapAgentSheet,
} from '@/types/mapAgentNotes'

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function isStarColor(c: unknown): c is LineupStarColor {
  return c === 'red' || c === 'black' || c === 'blue' || c === 'green' || c === 'yellow'
}

function isPinSize(s: unknown): s is LineupPinSize {
  return s === 's' || s === 'm' || s === 'l'
}

function isSafePersistedAimFileName(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp|gif)$/i.test(s)
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0
  return Math.min(1, Math.max(0, n))
}

/** 将旧 persist（含 `position` 字符串）规范为当前条目结构 */
function normalizeEntryFromPersist(e: unknown): MapAgentLineupEntry {
  const x = e as Record<string, unknown>
  const id = String(x.id ?? '')
  const name = String(x.name ?? '')
  const site = (x.site === 'B' || x.site === 'C' ? x.site : 'A') as MapAgentLineupSite
  const side = (x.side === 'defense' ? 'defense' : 'attack') as MapAgentLineupSide
  const aim = String(x.aim ?? '')

  const aimImg = x.aimImageFile
  let aimImageFile: string | undefined
  if (typeof aimImg === 'string' && aimImg.trim() && isSafePersistedAimFileName(aimImg.trim())) {
    aimImageFile = aimImg.trim()
  }

  let positionPin: LineupPositionPin | null = null
  const pp = x.positionPin as Partial<LineupPositionPin> | null | undefined
  if (pp && typeof pp.nx === 'number' && typeof pp.ny === 'number' && isStarColor(pp.color)) {
    const hasDir =
      typeof pp.dirNx === 'number' &&
      typeof pp.dirNy === 'number' &&
      !Number.isNaN(pp.dirNx) &&
      !Number.isNaN(pp.dirNy)
    positionPin = {
      nx: clamp01(pp.nx),
      ny: clamp01(pp.ny),
      color: pp.color,
      ...(isPinSize(pp.size) ? { size: pp.size } : {}),
      ...(hasDir ? { dirNx: clamp01(pp.dirNx as number), dirNy: clamp01(pp.dirNy as number) } : {}),
    }
  }

  const legacyRaw = x.position
  const legacy =
    !positionPin &&
    typeof legacyRaw === 'string' &&
    legacyRaw.trim()
      ? legacyRaw.trim()
      : undefined

  return {
    id,
    name,
    site,
    side,
    positionPin,
    aim,
    ...(aimImageFile ? { aimImageFile } : {}),
    ...(legacy ? { positionLegacy: legacy } : {}),
  }
}

function migrateSheetsV4(sheetsByMap: Record<string, MapAgentSheet[]>): Record<string, MapAgentSheet[]> {
  const out: Record<string, MapAgentSheet[]> = {}
  for (const [map, sheets] of Object.entries(sheetsByMap)) {
    out[map] = sheets.map((sheet) => ({
      ...sheet,
      entries: sheet.entries.map((e) => normalizeEntryFromPersist(e)),
    }))
  }
  return out
}

export type NewLineupPayload = {
  name: string
  site: MapAgentLineupSite
  side: MapAgentLineupSide
  positionPin: LineupPositionPin | null
  aim: string
  aimImageFile?: string
}

type PersistedSlice = { sheetsByMap: Record<string, MapAgentSheet[]> }

type MapAgentNotesState = {
  sheetsByMap: Record<string, MapAgentSheet[]>
  addSheet: (map: string, agent: string) => string | null
  removeSheet: (map: string, sheetId: string) => void
  addLineupEntry: (map: string, sheetId: string, payload: NewLineupPayload) => void
  updateLineupEntry: (
    map: string,
    sheetId: string,
    entryId: string,
    patch: Partial<
      Pick<MapAgentLineupEntry, 'name' | 'site' | 'side' | 'positionPin' | 'aim' | 'aimImageFile' | 'positionLegacy'>
    >,
  ) => void
  removeLineupEntry: (map: string, sheetId: string, entryId: string) => void
}

function mapSheets(
  state: MapAgentNotesState,
  map: string,
  fn: (sheets: MapAgentSheet[]) => MapAgentSheet[],
): Record<string, MapAgentSheet[]> {
  const prev = state.sheetsByMap[map] ?? []
  const next = fn(prev)
  const sheetsByMap = { ...state.sheetsByMap }
  if (next.length === 0) {
    delete sheetsByMap[map]
  } else {
    sheetsByMap[map] = next
  }
  return sheetsByMap
}

export const useMapAgentNotesStore = create<MapAgentNotesState>()(
  persist(
    (set) => ({
      sheetsByMap: {},
      addSheet: (map, agent) => {
        let newIdOut: string | null = null
        set((state) => {
          const prev = state.sheetsByMap[map] ?? []
          if (prev.some((s) => s.agent === agent)) {
            return state
          }
          const sheetId = newId()
          newIdOut = sheetId
          const sheet: MapAgentSheet = {
            id: sheetId,
            agent,
            entries: [],
          }
          return {
            sheetsByMap: {
              ...state.sheetsByMap,
              [map]: [...prev, sheet],
            },
          }
        })
        return newIdOut
      },
      removeSheet: (map, sheetId) =>
        set((state) => ({
          sheetsByMap: mapSheets(state, map, (prev) => prev.filter((s) => s.id !== sheetId)),
        })),
      addLineupEntry: (map, sheetId, payload) =>
        set((state) => {
          const entry: MapAgentLineupEntry = {
            id: newId(),
            name: payload.name.trim(),
            site: payload.site,
            side: payload.side,
            positionPin: payload.positionPin,
            aim: payload.aim,
            ...(payload.aimImageFile ? { aimImageFile: payload.aimImageFile } : {}),
          }
          return {
            sheetsByMap: mapSheets(state, map, (prev) =>
              prev.map((s) => (s.id === sheetId ? { ...s, entries: [...s.entries, entry] } : s)),
            ),
          }
        }),
      updateLineupEntry: (map, sheetId, entryId, patch) =>
        set((state) => ({
          sheetsByMap: mapSheets(state, map, (prev) =>
            prev.map((s) => {
              if (s.id !== sheetId) return s
              return {
                ...s,
                entries: s.entries.map((e) => {
                  if (e.id !== entryId) return e
                  let next: MapAgentLineupEntry = {
                    ...e,
                    ...patch,
                    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
                  }
                  if (patch.positionPin !== undefined && patch.positionPin !== null) {
                    delete next.positionLegacy
                  }
                  if (Object.prototype.hasOwnProperty.call(patch, 'aimImageFile') && !patch.aimImageFile) {
                    delete next.aimImageFile
                  }
                  return next
                }),
              }
            }),
          ),
        })),
      removeLineupEntry: (map, sheetId, entryId) =>
        set((state) => ({
          sheetsByMap: mapSheets(state, map, (prev) =>
            prev.map((s) =>
              s.id === sheetId
                ? { ...s, entries: s.entries.filter((e) => e.id !== entryId) }
                : s,
            ),
          ),
        })),
    }),
    {
      name: 'better-valorant-map-agent-notes-v3',
      version: 5,
      migrate: (persistedState, fromVersion) => {
        const p = persistedState as PersistedSlice | null | undefined
        if (!p?.sheetsByMap) return persistedState as PersistedSlice
        if (fromVersion >= 5) return p
        return { sheetsByMap: migrateSheetsV4(p.sheetsByMap) }
      },
      partialize: (s) => ({ sheetsByMap: s.sheetsByMap }),
    },
  ),
)
