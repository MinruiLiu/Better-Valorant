/**
 * Valorant match/party/pregame HTTP APIs live on GLZ, not the Riot Client lockfile port.
 * @see https://valapidocs.techchrism.me/endpoint/pre-game-player
 * @see https://valapidocs.techchrism.me/endpoint/party
 */

/** e.g. `...@br1.pvp.net` → `br1` */
export function riotClusterFromChatSessionPid(pid: string | undefined | null): string | null {
  if (!pid) return null
  const m = pid.trim().match(/@([a-zA-Z0-9]+)\.pvp\.net$/i)
  return m ? m[1].toLowerCase() : null
}

/**
 * Map Riot cluster id (e.g. `br1`, `na1`, `eu`, `pbe1`) to `glz-{region}-1.{shard}.a.pvp.net`.
 * Shard is Riot routing shard (na / eu / ap / kr / pbe), not the same as cluster suffix.
 */
export function riotClusterToGlzHostname(cluster: string | undefined | null): string | null {
  if (!cluster) return null
  const base = cluster.trim().toLowerCase().replace(/[0-9]+$/, '')
  if (!base) return null

  const row = GLZ_BY_CLUSTER[base]
  if (!row) return null
  const { glzRegion, shard } = row
  return `glz-${glzRegion}-1.${shard}.a.pvp.net`
}

/** Prefer presence region, then session.region, then @shard from session pid. */
export function resolveValorantGlzHostname(hints: {
  presenceRegion?: string | null
  sessionRegion?: string | null
  sessionPid?: string | null
}): string | null {
  const ordered = [
    hints.presenceRegion,
    hints.sessionRegion,
    riotClusterFromChatSessionPid(hints.sessionPid),
  ]
  for (const c of ordered) {
    const h = riotClusterToGlzHostname(c)
    if (h) return h
  }
  return null
}

const GLZ_BY_CLUSTER: Record<string, { glzRegion: string; shard: string }> = {
  na: { glzRegion: 'na', shard: 'na' },
  latam: { glzRegion: 'latam', shard: 'na' },
  br: { glzRegion: 'br', shard: 'na' },
  eu: { glzRegion: 'eu', shard: 'eu' },
  ap: { glzRegion: 'ap', shard: 'ap' },
  kr: { glzRegion: 'kr', shard: 'kr' },
  /** PBE routing */
  pbe: { glzRegion: 'na', shard: 'pbe' },
  /** Common alternate cluster prefixes → same GLZ row as docs */
  jp: { glzRegion: 'ap', shard: 'ap' },
  tr: { glzRegion: 'eu', shard: 'eu' },
  ru: { glzRegion: 'eu', shard: 'eu' },
}
