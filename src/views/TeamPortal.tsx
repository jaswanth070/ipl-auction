import { useEffect, useMemo, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Hand, Star, Timer } from 'lucide-react'
import { ROLES, TIERS, type AuctionEvent, type Role } from '../engine/types.ts'
import { ROLE_NAMES, ROLE_ONE, bidBlock, bidTone, cheapestFinish, cr, fairPrice, increment, nextBid, openPlayers, playerOf, scoreboard, statsOf, teamOf, type TeamStats } from '../engine/rules.ts'
import { send, useEvent, useSession } from '../live.ts'
import { Blocked, Chip, Panel, PurseBar, RoleIcon, Tabs, TierMark, TopBar, tint } from '../ui/common.tsx'
import { Board } from '../ui/Board.tsx'
import { Leaderboard, Upcoming } from '../ui/tables.tsx'

function BidPad({ ev, id, canBid }: { ev: AuctionEvent; id: string; canBid: boolean }) {
  const lot = ev.lot, next = nextBid(ev), real = bidBlock(ev, id), why = real ?? (canBid ? null : 'View only'), limit = lot?.limits[id]
  const steps = useMemo(() => { const out = [next]; for (let i = 0; i < 2; i++) out.push(out[out.length - 1] + increment(out[out.length - 1])); return out }, [next])
  const tone = lot ? bidTone(ev, id, next) : 'ok'
  const label = why === 'Leading' ? 'You lead' : why === 'Closed' || !lot ? 'Bidding closed' : why ?? `Bid ${cr(next)} Cr`
  return (
    <div className="bidpad" data-state={why === 'View only' ? 'closed' : why === 'Leading' ? 'lead' : why === 'Closed' || !lot ? 'closed' : why ? 'stop' : tone}>
      <button className="bidbtn" disabled={!!why} onClick={() => send({ type: 'bid', team: id, amount: next })}>{!why && <Hand />}{label}</button>
      <div className="jumps">{lot && steps.slice(1).map((a) => <button key={a} className="btn" disabled={!!why || a > (limit?.max ?? 0)} onClick={() => send({ type: 'bid', team: id, amount: a })}>{cr(a)}</button>)}</div>
      <div className="maxbid"><span>Max bid</span><strong>{!limit || why === 'Closed' ? '–' : limit.block ? <Blocked why={limit.block} /> : cr(limit.max)}</strong>{tone === 'tight' && why !== 'Closed' && !limit?.block && <em>Tight for remaining slots</em>}</div>
    </div>
  )
}

function Squad({ ev, s }: { ev: AuctionEvent; s: TeamStats }) {
  return (
    <div className="squad">{ROLES.map((r) => {
      const mine = s.squad.filter((p) => p.role === r).sort((a, b) => b.points - a.points), min = ev.rules.roleMin[r], max = ev.rules.roleMax[r]
      return (
        <section key={r} data-met={mine.length >= min}>
          <h3><RoleIcon role={r} />{ROLE_NAMES[ev.skin][r]}<b>{mine.length}/{max}</b></h3>
          <ol>{Array.from({ length: max }, (_, i) => mine[i]
            ? <li key={i}><TierMark tier={mine[i].tier} /><span>{mine[i].name}</span><small>{mine[i].points}</small><b>{cr(mine[i].price!)}</b></li>
            : <li key={i} className={i < min ? 'need' : 'opt'}>{i < min ? 'Required' : 'Optional'}</li>)}</ol>
        </section>
      )
    })}</div>
  )
}

function Catalogue({ ev, id, canBid }: { ev: AuctionEvent; id: string; canBid: boolean }) {
  const [role, setRole] = useState<Role | ''>(''), [tier, setTier] = useState(''), [q, setQ] = useState(''), [mine, setMine] = useState(false)
  const t = teamOf(ev, id), nominate = ev.status === 'nominating', full = statsOf(ev, id).slots === 0
  const rows = ev.players.filter((p) => (nominate ? p.status === 'unsold' : true) && (!role || p.role === role) && (!tier || p.tier === tier) && (!mine || t.shortlist.includes(p.id)) && p.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.points - a.points)
  return (
    <>
      <div className="filters">
        <input type="search" placeholder="Search players" aria-label="Search players" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)}><option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[ev.skin][r]}</option>)}</select>
        <select aria-label="Tier" value={tier} onChange={(e) => setTier(e.target.value)}><option value="">All tiers</option>{TIERS.map((x) => <option key={x}>{x}</option>)}</select>
        <button className="btn small" aria-pressed={mine} onClick={() => setMine(!mine)}><Star />Shortlist {t.shortlist.length}</button>
        {nominate && <b className="count">{full ? 'Squad full' : `${t.nominations.length} of ${ev.rules.nominations} nominated`}</b>}
      </div>
      <div className="scroll"><table>
        <thead><tr><th></th><th>Player</th><th>Role</th><th>Tier</th><th className="n">Points</th><th className="n">Base</th><th className="n">Fair</th><th>Status</th></tr></thead>
        <tbody>{rows.map((p) => <tr key={p.id}>
          <td><button className="star" aria-pressed={t.shortlist.includes(p.id)} aria-label={`Shortlist ${p.name}`} onClick={() => send({ type: 'shortlist', team: id, player: p.id })}><Star size={16} /></button></td>
          <td>{p.name}</td><td>{ROLE_ONE[ev.skin][p.role]}</td><td><TierMark tier={p.tier} /></td><td className="n">{p.points}</td><td className="n">{cr(ev.rules.base[p.tier])}</td><td className="n">{cr(fairPrice(p.points), 1)}</td>
          <td>{p.status === 'sold' ? <span className="soldto"><Chip ev={ev} id={p.soldTo!} />{cr(p.price!)}</span> : nominate ? <button className="btn small" disabled={full || !canBid} aria-pressed={t.nominations.includes(p.id)} onClick={() => send({ type: 'nominate', team: id, player: p.id })}>{t.nominations.includes(p.id) ? 'Nominated' : 'Nominate'}</button> : p.status === 'unsold' ? 'Unsold' : 'To come'}</td>
        </tr>)}</tbody>
      </table>{!rows.length && <p className="none">No players match</p>}</div>
    </>
  )
}

export function TeamPortal() {
  const { id = '' } = useParams(), ev = useEvent(), team = ev.teams.find((t) => t.id === id)
  const [tab, setTab] = useState<'squad' | 'players' | 'ranks'>('squad')
  useEffect(() => { if (ev.status === 'nominating') setTab('players') }, [ev.status])
  const { user } = useSession(), canBid = user?.role === 'Admin' || !!user?.canBid
  const s = statsOf(ev, id)
  const reserve = useMemo(() => cheapestFinish(ev.rules, s.roles, s.aStar, s.a, openPlayers(ev)) ?? 0, [ev.players, ev.rules, id])
  if (!team) return <Navigate to="/" replace />
  const scores = scoreboard(ev), rank = scores.findIndex((x) => x.team === id), next = ev.queue.find((q) => team.shortlist.includes(q)), out = ev.rules.timeouts - team.timeoutsUsed
  return (
    <div className="screen teamscreen" style={tint(team.color)}>
      <TopBar ev={ev} guide="team" role={<><Chip ev={ev} id={id} name /><span className="owner">{team.owner}</span></>} />
      <main className="console">
        <div className="main">
          <Board ev={ev} />
          <BidPad ev={ev} id={id} canBid={canBid} />
          <Panel className="fill" extra={<Tabs value={tab} onChange={setTab} options={[['squad', `Squad ${s.squad.length}/${ev.rules.squad}`], ['players', 'Players'], ['ranks', 'Leaderboard']]} />}>
            {tab === 'squad' ? <Squad ev={ev} s={s} /> : tab === 'players' ? <Catalogue ev={ev} id={id} canBid={canBid} /> : <Leaderboard ev={ev} mine={id} />}
          </Panel>
        </div>
        <aside className="rail">
          <Panel title="Purse" className="pursepanel">
            <p className="figure">{cr(s.purse)}<small>Cr left</small></p>
            <PurseBar ev={ev} s={s} held={reserve} showKey />
            <dl className="facts"><div><dt>Slots left</dt><dd>{s.slots}</dd></div><div><dt>Per slot</dt><dd>{s.slots ? cr(s.purse / s.slots, 1) : '–'}</dd></div><div><dt>A*</dt><dd>{s.aStar}/{ev.rules.capAStar}</dd></div><div><dt>A</dt><dd>{s.a}/{ev.rules.capA}</dd></div><div><dt>Rank</dt><dd>{rank + 1}</dd></div><div><dt>Score</dt><dd>{scores[rank].total.toFixed(1)}</dd></div></dl>
            <button className="btn wide" disabled={ev.status !== 'live' || out < 1 || !canBid} onClick={() => send({ type: 'timeout', team: id })}><Timer />Time-out<span className="count">{out} left</span></button>
          </Panel>
          <Panel title="Rivals"><table className="rivals"><thead><tr><th>Team</th><th className="n">Purse</th><th className="n">Slots</th><th className="n">Max</th></tr></thead><tbody>{ev.teams.filter((t) => t.id !== id).map((t) => { const r = statsOf(ev, t.id), l = ev.lot?.limits[t.id]; return <tr key={t.id} data-lead={ev.lot?.bids[ev.lot.bids.length - 1]?.team === t.id} style={tint(t.color)}><td><Chip ev={ev} id={t.id} name /></td><td className="n">{cr(r.purse)}</td><td className="n">{r.slots}</td><td className="n">{!l || l.block ? '–' : cr(l.max)}</td></tr> })}</tbody></table></Panel>
          <Panel title="Next up" className="fill" extra={next && <span className="count"><Star size={13} />{playerOf(ev, next).name} in {ev.queue.indexOf(next) + 1}</span>}><Upcoming ev={ev} count={10} team={id} /></Panel>
        </aside>
      </main>
    </div>
  )
}
