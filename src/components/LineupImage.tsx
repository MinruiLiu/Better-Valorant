type LineupImageProps = {
  src: string
  alt: string
  className?: string
}

export function LineupImage({ src, alt, className }: LineupImageProps) {
  return (
    <div
      className={[
        'relative overflow-hidden rounded-xl border border-valorant-border bg-black/40',
        className,
      ].join(' ')}
    >
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-cover"
        loading="lazy"
        decoding="async"
        onError={(event) => {
          const target = event.currentTarget
          target.style.display = 'none'
          const placeholder = target.nextElementSibling as HTMLElement | null
          if (placeholder) placeholder.style.display = 'flex'
        }}
      />
      <div
        className="absolute inset-0 hidden flex-col items-center justify-center gap-2 bg-gradient-to-br from-valorant-panel to-black p-6 text-center text-sm text-valorant-muted"
        aria-hidden
      >
        <span className="text-xs uppercase tracking-[0.3em] text-valorant-accent">
          Placeholder
        </span>
        图片缺失或路径无效 — 请将资源放到 public 目录并保持 JSON 路径一致。
      </div>
    </div>
  )
}
