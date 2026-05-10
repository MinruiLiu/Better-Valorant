import type { Lineup } from '@/types/lineup'
import { VALORANT_MAP_DISPLAY_NAMES } from '@/data/valorantMaps'

const rawModules = import.meta.glob<{ default: Lineup }>('./lineups/*.json', {
  eager: true,
})

export const lineups: Lineup[] = Object.values(rawModules).map((m) => m.default)

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b))
}

export function getMaps(): string[] {
  return uniqueSorted([...VALORANT_MAP_DISPLAY_NAMES, ...lineups.map((l) => l.map)])
}

export function getAgentsForMap(map: string): string[] {
  return uniqueSorted(lineups.filter((l) => l.map === map).map((l) => l.agent))
}

export function getAbilitiesFor(map: string, agent: string): string[] {
  return uniqueSorted(
    lineups.filter((l) => l.map === map && l.agent === agent).map((l) => l.ability),
  )
}

export function findLineup(map: string, agent: string, ability: string): Lineup | null {
  return (
    lineups.find((l) => l.map === map && l.agent === agent && l.ability === ability) ?? null
  )
}
