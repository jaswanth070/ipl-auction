import type { AuctionEvent } from '../engine/types.ts'
import { ROLES } from '../engine/types.ts'
import { bidBlock, bidTone, cr, isOnline, nextBid, playerOf, scoreboard, statsOf, teamOf, toCome } from '../engine/rules.ts'
import { send } from '../live.ts'
import { Blocked, Chip, Pips, RoleHeads, RoleIcon, TierMark, tint } from './common.tsx'

export function TeamTable({ ev, controls, keys }: { ev: AuctionEvent; controls?: boolean; keys?: boolean }) {
  const scores = scoreboard(ev), next = nextBid(ev)
  const lead = ev.lot?.bids[ev.lot.bids.length - 1]?.team
  const bidding = ev.lot && (ev.lot.phase === 'open' || ev.lot.phase === 'bidding')
  return (
    <div className="scroll">
      <table className={'teams' + (controls ? ' bidding' : '')}>
        <thead><tr><th>Team</th><th className="n">Purse</th><th className="n">Slots</th><th className="n">Max bid</th><RoleHeads ev={ev} /><th className="n">A*</th><th className="n">A</th><th className="n">Score</th><th>Time-outs</th>{controls && <th className="n">Bid</th>}</tr></thead>
        <tbody>
          {ev.teams.map((t, i) => {
            const s = statsOf(ev, t.id), limit = ev.lot?.limits[t.id], rank = scores.findIndex((x) => x.team === t.id)
            const tone = bidding ? bidTone(ev, t.id, next) : 'ok', why = bidBlock(ev, t.id)
            return (
              <tr key={t.id} data-lead={lead === t.id} style={tint(t.color)}>
                <td><Chip ev={ev} id={t.id} name /><i className="online" data-on={isOnline(ev, t.id)} title={isOnline(ev, t.id) ? 'Connected' : 'Disconnected'} /></td>
                <td className="n purse"><b>{cr(s.purse)}</b><i className="mini"><i style={{ width: (s.purse / ev.rules.purse) * 100 + '%' }} /></i></td>
                <td className="n">{s.slots}</td>
                <td className="n">{!bidding || !limit ? '–' : limit.block ? <Blocked why={limit.block} /> : <span className="max" data-tone={tone}>{cr(limit.max)}</span>}</td>
                {ROLES.map((r) => <td key={r}><Pips ev={ev} s={s} role={r} /></td>)}
                <td className="n" data-full={s.aStar >= ev.rules.capAStar}>{s.aStar}/{ev.rules.capAStar}</td>
                <td className="n" data-full={s.a >= ev.rules.capA}>{s.a}/{ev.rules.capA}</td>
                <td className="n"><b>{scores[rank].total.toFixed(1)}</b> <small>{rank + 1}</small></td>
                <td><button className="link" disabled={!controls || ev.status !== 'live' || t.timeoutsUsed >= ev.rules.timeouts} onClick={() => send({ type: 'timeout', team: t.id })} title="Call time-out" aria-label={`Call time-out for ${t.name}`}>
                  <span className="pips">{Array.from({ length: ev.rules.timeouts }, (_, i) => <i key={i} className={i < ev.rules.timeouts - t.timeoutsUsed ? 'on' : 'opt'} />)}</span></button></td>
                {controls && <td className="n"><button className="btn small" disabled={!!why} onClick={() => send({ type: 'bid', team: t.id, amount: next })}>{why === 'Leading' ? 'Leading' : why ? '–' : cr(next)}{keys && !why && i < 9 && <kbd>{i + 1}</kbd>}</button></td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const PARTS = [['strength', 'Strength', 35], ['coverage', 'Coverage', 15], ['depth', 'Depth', 5], ['value', 'Value', 15], ['purse', 'Purse', 10], ['pitch', 'Pitch', 20]] as const
export function Leaderboard({ ev, compact, mine }: { ev: AuctionEvent; compact?: boolean; mine?: string }) {
  const rows = scoreboard(ev)
  if (compact) return (
    <ol className="ranks">{rows.map((r) => (
      <li key={r.team} style={tint(teamOf(ev, r.team).color)} data-mine={r.team === mine}><Chip ev={ev} id={r.team} name /><i className="mini"><i style={{ width: r.total + '%' }} /></i><b>{r.total.toFixed(1)}</b></li>
    ))}</ol>
  )
  return (
    <div className="scroll"><table className="leaderboard">
      <thead><tr><th className="n">#</th><th>Team</th>{PARTS.map(([k, l, m]) => <th key={k} className="n">{l} <small>/{m}</small></th>)}<th className="n">Total</th><th className="n">Points</th><th className="n">Spent</th><th className="n">Against fair</th></tr></thead>
      <tbody>{rows.map((r, i) => {
        const saved = r.stats.fair - r.stats.spent
        return (
          <tr key={r.team} style={tint(teamOf(ev, r.team).color)} data-lead={r.team === mine}>
            <td className="n rank">{i + 1}</td><td><Chip ev={ev} id={r.team} name /></td>
            {PARTS.map(([k, , m]) => <td key={k} className="n part"><span>{k === 'pitch' && !teamOf(ev, r.team).pitch ? '–' : r[k].toFixed(k === 'depth' || k === 'coverage' || k === 'purse' ? 0 : 1)}</span><i className="mini"><i style={{ width: (r[k] / m) * 100 + '%' }} /></i></td>)}
            <td className="n total">{r.total.toFixed(1)}</td><td className="n">{r.stats.points}</td><td className="n">{cr(r.stats.spent)}</td>
            <td className="n">{saved >= 0 ? 'Saved ' : 'Over '}{cr(Math.abs(saved), 1)}</td>
          </tr>
        )
      })}</tbody>
    </table></div>
  )
}

export function Upcoming({ ev, count = 6, team }: { ev: AuctionEvent; count?: number; team?: string }) {
  const stars = team ? teamOf(ev, team).shortlist : []
  if (ev.status === 'setup') return <p className="none">{toCome(ev)} players. The order is drawn when the auction starts</p>
  if (!ev.queue.length) return <p className="none">Nobody left in this round</p>
  return <ol className="upcoming">{ev.queue.slice(0, count).map((id) => { const p = playerOf(ev, id); return (
    <li key={id} data-star={stars.includes(id)}><RoleIcon role={p.role} /><span>{p.name}</span><TierMark tier={p.tier} /><b>{p.points}</b></li>
  ) })}</ol>
}
export function Bids({ ev }: { ev: AuctionEvent }) {
  if (!ev.lot?.bids.length) return <p className="none">No bids yet</p>
  return <ol className="bids">{[...ev.lot.bids].reverse().map((b) => <li key={b.amount}><Chip ev={ev} id={b.team} name /><b>{cr(b.amount)}</b></li>)}</ol>
}
export function Sales({ ev, count = 30 }: { ev: AuctionEvent; count?: number }) {
  const sold = ev.players.filter((p) => p.soldAt).sort((a, b) => b.soldAt! - a.soldAt!).slice(0, count)
  if (!sold.length) return <p className="none">No sales yet</p>
  return <ol className="sales">{sold.map((p) => <li key={p.id}><Chip ev={ev} id={p.soldTo!} /><span>{p.name}</span><TierMark tier={p.tier} /><b>{cr(p.price!)}</b></li>)}</ol>
}
