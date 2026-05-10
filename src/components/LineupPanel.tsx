import type { Lineup } from '@/types/lineup'
import { LineupImage } from '@/components/LineupImage'

type LineupPanelProps = {
  lineup: Lineup | null
}

export function LineupPanel({ lineup }: LineupPanelProps) {
  if (!lineup) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-valorant-border bg-valorant-panel/40 p-10 text-center text-valorant-muted">
        请选择地图、特工与技能以查看对应 lineup。
      </div>
    )
  }

  return (
    <section className="grid h-full min-h-0 gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <LineupImage
        src={lineup.image}
        alt={lineup.title}
        className="min-h-[280px] lg:min-h-0"
      />

      <div className="flex min-h-0 flex-col rounded-2xl border border-valorant-border bg-valorant-panel/70 p-6 shadow-panel backdrop-blur">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-valorant-muted">
              {lineup.map} · {lineup.agent} · {lineup.ability}
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold text-white">
              {lineup.title}
            </h2>
          </div>
          <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-valorant-muted">
            同步至叠层窗口
          </span>
        </div>

        <ol className="mt-2 flex-1 space-y-3 overflow-y-auto pr-1 text-sm leading-relaxed text-slate-200">
          {lineup.instructions.map((step, index) => (
            <li
              key={`${lineup.title}-${index}`}
              className="flex gap-3 rounded-lg border border-white/5 bg-black/25 px-4 py-3"
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-valorant-accent/20 text-xs font-bold text-valorant-accent">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
