import { VALORANT_MAP_DISPLAY_NAMES } from '@/data/valorantMaps'

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b))
}

export function getMaps(): string[] {
  return uniqueSorted([...VALORANT_MAP_DISPLAY_NAMES])
}
