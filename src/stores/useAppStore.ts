import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type AppState = {
  selectedMap: string | null
  selectedAgent: string | null
  selectedAbility: string | null
  opacity: number
  /** When true, overlay ignores mouse (full click-through; normal for fullscreen over game). */
  clickThroughLocked: boolean
  setSelectedMap: (value: string | null) => void
  setSelectedAgent: (value: string | null) => void
  setSelectedAbility: (value: string | null) => void
  setOpacity: (value: number) => void
  setClickThroughLocked: (value: boolean) => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      selectedMap: null,
      selectedAgent: null,
      selectedAbility: null,
      opacity: 0.92,
      clickThroughLocked: true,
      setSelectedMap: (value) => set({ selectedMap: value }),
      setSelectedAgent: (value) => set({ selectedAgent: value }),
      setSelectedAbility: (value) => set({ selectedAbility: value }),
      setOpacity: (value) => set({ opacity: value }),
      setClickThroughLocked: (value) => set({ clickThroughLocked: value }),
    }),
    {
      name: 'better-valorant-store-v3',
      partialize: (state) => ({
        selectedMap: state.selectedMap,
        selectedAgent: state.selectedAgent,
        selectedAbility: state.selectedAbility,
        opacity: state.opacity,
        clickThroughLocked: state.clickThroughLocked,
      }),
    },
  ),
)
