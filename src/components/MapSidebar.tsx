type MapSidebarProps = {
  maps: string[]
  selectedMap: string | null
  onSelectMap: (map: string | null) => void
}

export function MapSidebar({ maps, selectedMap, onSelectMap }: MapSidebarProps) {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-valorant-border bg-valorant-panel/90 shadow-panel">
      <div className="border-b border-valorant-border px-4 py-4">
        <p className="text-xs uppercase tracking-[0.25em] text-valorant-muted">Maps</p>
        <p className="mt-1 text-lg font-semibold text-white">Select map</p>
      </div>
      <nav className="flex-1 overflow-y-auto p-3">
        <ul className="space-y-1">
          <li>
            <button
              type="button"
              onClick={() => onSelectMap(null)}
              className={[
                'w-full rounded-lg px-3 py-2.5 text-left text-sm transition',
                selectedMap === null
                  ? 'bg-valorant-accent/15 text-white shadow-valorant ring-1 ring-valorant-accent/60'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white',
              ].join(' ')}
            >
              无
            </button>
          </li>
          {maps.map((map) => {
            const active = map === selectedMap
            return (
              <li key={map}>
                <button
                  type="button"
                  onClick={() => onSelectMap(map)}
                  className={[
                    'w-full rounded-lg px-3 py-2.5 text-left text-sm transition',
                    active
                      ? 'bg-valorant-accent/15 text-white shadow-valorant ring-1 ring-valorant-accent/60'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white',
                  ].join(' ')}
                >
                  {map}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}
