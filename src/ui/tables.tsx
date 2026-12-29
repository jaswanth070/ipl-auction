import { ROLES, type AuctionEvent } from '../engine/types.ts'
import { ROLE_NAMES, canOffer, cr, openPlayers, scoreboard, statsOf, teamOf } from '../engine/rules.ts'
import { Chip, RoleIcon, tint } from './common.tsx'

/** Every team on one line: money, what they can pay now, and who they still have to buy. */
export function TeamTable({ ev, mine }: { ev: AuctionEvent; mine?: string }) {
  const lot = ev.lot?.phase === 'bidding' ? ev.lot : null, lead = ev.lot?.bids.at(-1)?.team
  return (
    <div className="scroll"><table className="teams">
      <thead>
        <tr><th rowSpan={2}>Team</th><th rowSpan={2} className="n">Money left</th><th rowSpan={2} className="n">{lot ? 'Can pay up to' : 'Spent'}</th><th rowSpan={2} className="n">Players</th><th colSpan={5} className="group">Bought, out of the minimum needed</th></tr>
        <tr>{ROLES.map((r) => <th key={r} className="c">{ROLE_NAMES[ev.skin][r]}</th>)}</tr>
      </thead>
      <tbody>{ev.teams.map((t) => {
        const s = statsOf(ev, t.id), limit = lot?.limits[t.id], out = lot?.sealed && !canOffer(ev).includes(t.id)
        return (
          <tr key={t.id} style={tint(t.color)} data-lead={lead === t.id || mine === t.id}>
            <td><Chip ev={ev} id={t.id} name /></td>
            <td className="n big">{cr(s.purse)}</td>
            <td className="n">{!limit ? cr(s.spent) : limit.block || out ? <span className="cannot">{limit.block ?? 'Not bidding'}</span> : <b>{cr(limit.max)}</b>}</td>
            <td className="n"><b>{s.squad.length}</b> of {ev.rules.squad}</td>
            {ROLES.map((r) => { const min = ev.rules.roleMin[r]; return <td key={r} className="c" data-met={s.roles[r] >= min}><b>{s.roles[r]}</b> / {min}</td> })}
          </tr>
        )
      })}</tbody>
    </table></div>
  )
}

export function LeftByRole({ ev }: { ev: AuctionEvent }) {
  const open = openPlayers(ev)
  return <ul className="leftby" aria-label="Players still available">{ROLES.map((r) => <li key={r}><RoleIcon role={r} /><span>{ROLE_NAMES[ev.skin][r]}</span><b>{open.filter((p) => p.role === r && p.id !== ev.lot?.playerId).length}</b></li>)}</ul>
}

const PARTS = [['strength', 'Strength', 35], ['coverage', 'Coverage', 15], ['depth', 'Depth', 5], ['value', 'Value', 15], ['purse', 'Money left', 10], ['pitch', 'Pitch', 20]] as const
export function Leaderboard({ ev }: { ev: AuctionEvent }) {
  const rows = scoreboard(ev)
  return (
    <div className="scroll"><table className="leaderboard">
      <thead><tr><th className="n">#</th><th>Team</th>{PARTS.map(([k, l, m]) => <th key={k} className="n">{l} <small>/{m}</small></th>)}<th className="n">Total</th></tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.team} style={tint(teamOf(ev, r.team).color)}>
          <td className="n rank">{i + 1}</td><td><Chip ev={ev} id={r.team} name /></td>
          {PARTS.map(([k]) => <td key={k} className="n">{k === 'pitch' && !teamOf(ev, r.team).pitch ? '–' : r[k].toFixed(k === 'value' || k === 'strength' ? 1 : 0)}</td>)}
          <td className="n total">{r.total.toFixed(1)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  )
}
