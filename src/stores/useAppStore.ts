import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type AppState = {
  selectedMap: string | null
  /** 叠层只读展示的特工（须为本图已添加过笔记的特工） */
  selectedOverlayAgent: string | null
  opacity: number
  /** When true, overlay ignores mouse (full click-through; normal for fullscreen over game). */
  clickThroughLocked: boolean
  setSelectedMap: (value: string | null) => void
  setSelectedOverlayAgent: (value: string | null) => void
  setOpacity: (value: number) => void
  setClickThroughLocked: (value: boolean) => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      selectedMap: null,
      selectedOverlayAgent: null,
      opacity: 0.92,
      clickThroughLocked: true,
      setSelectedMap: (value) => set({ selectedMap: value }),
      setSelectedOverlayAgent: (value) => set({ selectedOverlayAgent: value }),
      setOpacity: (value) => set({ opacity: value }),
      setClickThroughLocked: (value) => set({ clickThroughLocked: value }),
    }),
    {
      name: 'better-valorant-store-v4',
      partialize: (state) => ({
        selectedMap: state.selectedMap,
        selectedOverlayAgent: state.selectedOverlayAgent,
        opacity: state.opacity,
        clickThroughLocked: state.clickThroughLocked,
      }),
    },
  ),
)
