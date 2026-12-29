import { Maximize } from 'lucide-react'
import { ROLES, TIERS, type AuctionEvent, type Player, type Role } from '../engine/types.ts'
import { ROLE_NAMES, ROLE_SHORT, canOffer, cr, playerOf, scoreboard, statsOf, teamOf, toCome } from '../engine/rules.ts'
import { useEvent } from '../live.ts'
import { Face, RoleIcon, tint, useAwake } from '../ui/common.tsx'
import { LastResult, Stage } from '../ui/Stage.tsx'

/** One box for each player: the tier code of everyone bought, best first, then an empty box for each one the team still must buy. */
const Dist = ({ squad, role, min }: { squad: Player[]; role: Role; min: number }) => {
  const tiers = squad.filter((p) => p.role === role).map((p) => p.tier).sort((a, b) => TIERS.indexOf(a) - TIERS.indexOf(b)), n = tiers.length
  return <div className="dist" data-none={!n} data-many={Math.max(n, min) > 4}><b>{n}</b><span>{Array.from({ length: Math.max(n, min) }, (_, i) => <i key={i} data-on={i < n} data-tier={tiers[i]}>{tiers[i]}</i>)}</span></div>
}
const Key = () => <p className="key"><i data-on="true">A</i>Bought, by tier<i />Needed</p>
const Names = ({ long, short }: { long: string; short: string }) => <><span>{long}</span><abbr title={long}>{short}</abbr></>

/** Under the player on sale: one column for each team, so any row can be compared across the room. */
function TeamGrid({ ev }: { ev: AuctionEvent }) {
  const lot = ev.lot, lead = lot?.bids.at(-1)?.team, all = ev.teams.map((t) => statsOf(ev, t.id)), up = lot?.phase === 'bidding' ? playerOf(ev, lot.playerId).role : ''
  const able = lot?.sealed && lot.phase === 'bidding' ? canOffer(ev) : null
  const cell = (id: string) => ({ style: tint(teamOf(ev, id).color), 'data-lead': lead === id })
  return (
    <table className="grid">
      <thead><tr><td><Key /></td>{ev.teams.map((t) => <th key={t.id} scope="col" {...cell(t.id)}><Names long={t.name} short={t.code} /></th>)}</tr></thead>
      <tbody>
        {able && <tr className="bids"><th scope="row">Sealed bid</th>{ev.teams.map((t) => { const out = !able.includes(t.id), sent = lot!.submitted.includes(t.id); return <td key={t.id} aria-label={out ? 'Not bidding' : sent ? 'Bid is in' : 'Waiting'}><i data-sent={sent} data-out={out} /></td> })}</tr>}
        <tr className="cash"><th scope="row">Money left <small>₹ Cr</small></th>{all.map((s) => <td key={s.id} {...cell(s.id)}>{cr(s.purse).replace('₹', '')}</td>)}</tr>
        {ROLES.map((r) => <tr key={r} data-up={up === r}><th scope="row"><RoleIcon role={r} /><Names long={ROLE_NAMES[ev.skin][r]} short={ROLE_SHORT[ev.skin][r]} /></th>{all.map((s) => <td key={s.id} {...cell(s.id)}><Dist squad={s.squad} role={r} min={ev.rules.roleMin[r]} /></td>)}</tr>)}
        <tr className="sum"><th scope="row">Players <small>of {ev.rules.squad}</small></th>{all.map((s) => <td key={s.id} {...cell(s.id)}>{s.squad.length}</td>)}</tr>
      </tbody>
    </table>
  )
}

/** S Iyer, AM Ghazanfar. */
const shortName = (name: string) => name.replace(/^(\S)\S{2,} (?=\S)/, '$1 ')
function Ranking({ ev }: { ev: AuctionEvent }) {
  return (
    <div className="ranking"><table>
      <thead><tr><td className="rank" /><th className="team"><Key /></th><th className="c">Points <small>of 100</small></th><th className="star">Top buy</th>{ROLES.map((r) => <th key={r} className="c"><RoleIcon role={r} /><Names long={ROLE_NAMES[ev.skin][r]} short={ROLE_SHORT[ev.skin][r]} /></th>)}<th className="c">Players <small>of {ev.rules.squad}</small></th><th className="c">Money left <small>₹ Cr</small></th></tr></thead>
      <tbody>{scoreboard(ev).map(({ team, total, stats: s }, i) => { const t = teamOf(ev, team), star = [...s.squad].sort((a, b) => b.price! - a.price!)[0]; return (
        <tr key={team} style={tint(t.color)}>
          <td className="rank">{i + 1}</td><th scope="row" className="team"><Names long={t.name} short={t.code} /></th>
          <td className="total">{total.toFixed(1)}</td>
          <td className="star">{star && <div><Face p={star} /><p>{shortName(star.name)}<b>{cr(star.price!)} Cr</b></p></div>}</td>
          {ROLES.map((r) => <td key={r}><Dist squad={s.squad} role={r} min={ev.rules.roleMin[r]} /></td>)}
          <td>{s.squad.length}</td><td>{cr(s.purse).replace('₹', '')}</td>
        </tr>
      ) })}</tbody>
    </table></div>
  )
}

/** The operator switches this between the auction and the leaderboard. With `board` it always shows the leaderboard, for a second screen. */
export function PublicView({ board = false }: { board?: boolean }) {
  const ev = useEvent(), done = ev.status === 'complete', ranks = board || ev.screen === 'leaderboard' || done
  useAwake()
  return (
    <main className="public">
      <header><span className="mark">Bid<i>&amp;</i>Build</span><span className="title">{done ? 'Final leaderboard' : ranks ? 'Leaderboard' : ev.name}</span><LastResult ev={ev} />
        {!done && <span className="left"><b>{toCome(ev)}</b> to come</span>}
        <button className="full" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}><Maximize size={18} />Full screen</button></header>
      {ranks ? <Ranking ev={ev} /> : <Stage ev={ev} dots={false} />}
      {/* The reveal gets the whole screen for the few seconds it lasts. */}
      {!ranks && ev.lot?.phase !== 'revealed' && <TeamGrid ev={ev} />}
    </main>
  )
}
