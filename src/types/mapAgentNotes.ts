export type MapAgentLineupSite = 'A' | 'B' | 'C'

export type MapAgentLineupSide = 'attack' | 'defense'

export type LineupStarColor = 'red' | 'black' | 'blue' | 'green' | 'yellow'

/** 小地图星标尺寸（存 persist；缺省按中号渲染） */
export type LineupPinSize = 's' | 'm' | 'l'

/** 小地图上的站位标点（坐标为相对图片宽高的 0–1） */
export type LineupPositionPin = {
  nx: number
  ny: number
  color: LineupStarColor
  size?: LineupPinSize
  /** 看向方向：箭头顶点（第二次点击）；缺省为旧数据仅星标 */
  dirNx?: number
  dirNy?: number
}

/** 单条用户保存的 lineup */
export type MapAgentLineupEntry = {
  id: string
  name: string
  site: MapAgentLineupSite
  side: MapAgentLineupSide
  /** 新版：战术小地图上的星标；无标点时为 null */
  positionPin: LineupPositionPin | null
  /** 旧版纯文字站位（仅迁移数据展示，新保存不再写入） */
  positionLegacy?: string
  aim: string
  /** userData/lineup-aim-images 下的文件名，仅 Electron 写入 */
  aimImageFile?: string
}

export type MapAgentSheet = {
  id: string
  agent: string
  entries: MapAgentLineupEntry[]
}
