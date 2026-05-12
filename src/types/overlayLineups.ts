import type { MapAgentLineupEntry } from '@/types/mapAgentNotes'

/** 主窗口推给叠层窗口的只读 lineup 列表 */
export type OverlayLineupsSnapshot = {
  map: string
  agent: string
  entries: MapAgentLineupEntry[]
}
