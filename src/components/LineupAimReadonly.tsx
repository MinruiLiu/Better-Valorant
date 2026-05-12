import { useEffect, useState } from 'react'

import { resolveLineupAimImageUrl } from '@/lib/lineupAimImage'

export function LineupAimReadonly({ aim, aimImageFile }: { aim: string; aimImageFile?: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    if (!aimImageFile) {
      setUrl(null)
      return
    }
    resolveLineupAimImageUrl(aimImageFile).then((u) => {
      if (!cancelled) setUrl(u)
    })
    return () => {
      cancelled = true
    }
  }, [aimImageFile])
  const hasText = aim.trim().length > 0
  return (
    <div className="space-y-2">
      {url ? (
        <img
          src={url}
          alt="瞄准示意"
          className="max-h-72 w-auto max-w-full rounded-md border border-white/10 object-contain"
        />
      ) : null}
      {hasText ? <p className="whitespace-pre-wrap text-sm text-slate-200">{aim}</p> : null}
      {!hasText && !url ? <span className="text-sm text-slate-500">—</span> : null}
    </div>
  )
}
