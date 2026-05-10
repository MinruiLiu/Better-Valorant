type SelectorBarProps = {
  mapSelected: boolean
  agents: string[]
  abilities: string[]
  selectedAgent: string | null
  selectedAbility: string | null
  onSelectAgent: (agent: string | null) => void
  onSelectAbility: (ability: string | null) => void
}

export function SelectorBar({
  mapSelected,
  agents,
  abilities,
  selectedAgent,
  selectedAbility,
  onSelectAgent,
  onSelectAbility,
}: SelectorBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-4 border-b border-valorant-border bg-black/20 px-6 py-4">
      <div className="flex min-w-[220px] flex-1 flex-col gap-2">
        <span className="text-xs uppercase tracking-wider text-valorant-muted">Agent</span>
        <div className="flex flex-wrap gap-2">
          {agents.length === 0 ? (
            <span className="text-sm text-valorant-muted">
              {mapSelected ? '该地图暂无特工数据' : '请先选择地图'}
            </span>
          ) : (
            agents.map((agent) => {
              const active = agent === selectedAgent
              return (
                <button
                  key={agent}
                  type="button"
                  onClick={() => onSelectAgent(agent)}
                  className={[
                    'rounded-full px-3 py-1.5 text-sm font-medium transition',
                    active
                      ? 'bg-valorant-accent text-white shadow-valorant'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10',
                  ].join(' ')}
                >
                  {agent}
                </button>
              )
            })
          )}
        </div>
      </div>

      <div className="flex min-w-[220px] flex-1 flex-col gap-2">
        <span className="text-xs uppercase tracking-wider text-valorant-muted">Ability</span>
        <div className="flex flex-wrap gap-2">
          {abilities.length === 0 ? (
            <span className="text-sm text-valorant-muted">
              {!mapSelected ? '请先选择地图' : '请选择特工'}
            </span>
          ) : (
            abilities.map((ability) => {
              const active = ability === selectedAbility
              return (
                <button
                  key={ability}
                  type="button"
                  onClick={() => onSelectAbility(ability)}
                  className={[
                    'rounded-md border px-3 py-1.5 text-sm transition',
                    active
                      ? 'border-valorant-glow/70 bg-valorant-glow/10 text-valorant-glow'
                      : 'border-white/10 text-slate-300 hover:border-white/25 hover:text-white',
                  ].join(' ')}
                >
                  {ability}
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
