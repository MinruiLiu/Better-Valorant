import type { Lineup } from '@/types/lineup'
import { LineupImage } from '@/components/LineupImage'

type LineupCardProps = {
  lineup: Lineup | null
  /** Sits under overlay drag bar: flat top outer radius */
  attachChrome?: boolean
}

export function LineupCard({ lineup, attachChrome }: LineupCardProps) {
  const shell = attachChrome
    ? 'rounded-b-2xl rounded-t-none border-t-0'
    : 'rounded-2xl'
  if (!lineup) {
    return (
      <div
        className={`border border-white/10 bg-black/55 p-6 text-sm text-slate-300 shadow-panel backdrop-blur-md ${shell}`}
      >
        <p className="text-xs uppercase tracking-[0.25em] text-valorant-muted">Overlay</p>
        <p className="mt-3 text-base text-white">在主界面选择地图 / 特工 / 技能后，lineup 将同步显示在此处。</p>
        <p className="mt-3 text-xs text-slate-500">
          按 F2 隐藏叠层；按 F3 关闭穿透后可拖动顶栏移动窗口。
        </p>
      </div>
    )
  }

  return (
    <article
      className={`overflow-hidden border border-white/10 bg-black/60 shadow-panel backdrop-blur-md ${shell}`}
    >
      <div className="border-b border-white/10 px-4 py-3">
        <p className="text-[11px] uppercase tracking-[0.25em] text-valorant-muted">
          {lineup.map} · {lineup.agent} · {lineup.ability}
        </p>
        <h2 className="mt-1 font-display text-lg font-semibold text-white">{lineup.title}</h2>
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-[1.05fr_0.95fr]">
        <LineupImage src={lineup.image} alt={lineup.title} className="min-h-[180px]" />

        <ol className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1 text-sm text-slate-200">
          {lineup.instructions.map((step, index) => (
            <li
              key={`${lineup.title}-overlay-${index}`}
              className="flex gap-2 rounded-lg bg-white/5 px-3 py-2"
            >
              <span className="text-valorant-accent font-semibold">{index + 1}.</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </article>
  )
}
