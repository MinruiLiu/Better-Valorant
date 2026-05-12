import { useCallback, type MouseEvent } from 'react'

type PanelResizeHandleProps = {
  /** 分隔条在视觉上靠哪一侧（决定 hover 条位置） */
  edge: 'left' | 'right'
  ariaLabel: string
  /** 鼠标向右移动时为正的 deltaX；由调用方决定如何换算成宽度变化 */
  onResizeDelta: (deltaX: number) => void
}

/**
 * 竖向分隔拖拽条。放在左侧面板右缘时 edge="right"；放在右侧面板左缘时 edge="left"。
 */
export function PanelResizeHandle({ edge, ariaLabel, onResizeDelta }: PanelResizeHandleProps) {
  const onMouseDown = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      let lastX = e.clientX
      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - lastX
        lastX = ev.clientX
        onResizeDelta(dx)
      }
      const onUp = () => {
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        document.body.style.removeProperty('cursor')
        document.body.style.removeProperty('user-select')
      }
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [onResizeDelta],
  )

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={ariaLabel}
      onMouseDown={onMouseDown}
      className={[
        'group absolute top-0 z-30 flex h-full w-3 shrink-0 cursor-col-resize items-center justify-center border-0 bg-transparent p-0 outline-none',
        edge === 'right' ? 'right-0 translate-x-1/2' : 'left-0 -translate-x-1/2',
      ].join(' ')}
    >
      <span
        className={[
          'h-[min(70%,9rem)] w-1 rounded-full transition-colors',
          'bg-white/10 group-hover:bg-valorant-accent/70 group-active:bg-valorant-accent',
        ].join(' ')}
      />
    </button>
  )
}
