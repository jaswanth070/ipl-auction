import type { AuctionEvent } from '../engine/types.ts'
import { pace } from '../engine/rules.ts'

export function Pace({ ev }: { ev: AuctionEvent }) {
  const p = pace(ev), plan = ev.rules.planMinutes, played = ev.playedMs / 60000, span = Math.max(plan, p.projected) * 1.05
  return (
    <div className="pace" data-over={p.over > 2}>
      <div className="line"><i style={{ width: (played / span) * 100 + '%' }} /><i className="rest" style={{ width: ((p.projected - played) / span) * 100 + '%' }} /><b style={{ left: (plan / span) * 100 + '%' }} /></div>
      <p><span><b>{Math.round(played)}</b> min played</span><span><b>{Math.round(p.projected)}</b> projected</span><span><b>{plan}</b> planned</span></p>
    </div>
  )
}
