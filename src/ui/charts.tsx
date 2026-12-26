import { useState } from 'react'
import type { AuctionEvent, Player } from '../engine/types.ts'
import { cr, fairPrice, statsOf } from '../engine/rules.ts'
import { Chip } from './common.tsx'

/** Each sale against its fair price. Above the line, the team overpaid. */
export function PriceChart({ ev }: { ev: AuctionEvent }) {
  const [hover, setHover] = useState<Player | null>(null)
  const sold = ev.players.filter((p) => p.price !== undefined)
  const W = 520, H = 250, L = 34, B = 34, T = 10, R = 12
  const max = Math.max(10, Math.ceil(Math.max(0, ...sold.map((p) => Math.max(p.price!, fairPrice(p.points)))) / 5) * 5)
  const x = (v: number) => L + (v / max) * (W - L - R), y = (v: number) => H - B - (v / max) * (H - B - T)
  const ticks = Array.from({ length: Math.floor(max / 5) + 1 }, (_, i) => i * 5)
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Price paid against fair price for every sale">
        {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 6} y={y(t) + 4} textAnchor="end">{t}</text><text x={x(t)} y={H - B + 16} textAnchor="middle">{t}</text></g>)}
        <line className="ref" x1={x(0)} y1={y(0)} x2={x(max)} y2={y(max)} />
        <text className="axis" x={W - R} y={H - 3} textAnchor="end">Fair price, ₹ Cr</text><text className="axis" x={L + 6} y={T + 8}>Paid, ₹ Cr</text>
        {sold.map((p) => <g key={p.id} onMouseEnter={() => setHover(p)} onMouseLeave={() => setHover(null)}><circle cx={x(fairPrice(p.points))} cy={y(p.price!)} r="11" fill="transparent" /><circle className="dot" data-over={p.price! > fairPrice(p.points)} cx={x(fairPrice(p.points))} cy={y(p.price!)} r={hover?.id === p.id ? 6 : 4.5} /></g>)}
      </svg>
      <figcaption>{hover ? <><Chip ev={ev} id={hover.soldTo!} /><b>{hover.name}</b> paid {cr(hover.price!)}, fair {cr(fairPrice(hover.points), 1)}</> : <><i className="dotkey over" />Above fair price<i className="dotkey" />At or below</>}</figcaption>
    </figure>
  )
}

/** Savings against fair price, by team. */
export function SavingsChart({ ev }: { ev: AuctionEvent }) {
  const rows = ev.teams.map((t) => { const s = statsOf(ev, t.id); return { t, v: s.fair - s.spent } })
  const max = Math.max(5, ...rows.map((r) => Math.abs(r.v)))
  return (
    <div className="savings">
      <p><span>Overpaid</span><span>Saved</span></p>
      <ul>{rows.map(({ t, v }) => (
        <li key={t.id}><Chip ev={ev} id={t.id} name /><span className="axisbar"><i data-over={v < 0} style={{ width: (Math.abs(v) / max) * 50 + '%', [v < 0 ? 'right' : 'left']: '50%' }} /></span><b>{v > 0 ? '+' : v < 0 ? '−' : ''}{Math.abs(v).toFixed(1)}</b></li>
      ))}</ul>
    </div>
  )
}
