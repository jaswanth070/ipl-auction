import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Hand, Star, Timer } from 'lucide-react'
import { ROLES, TIERS, type AuctionEvent, type Role } from '../engine/types.ts'
import { ROLE_NAMES, ROLE_ONE, bidBlock, bidTone, cheapestFinish, cr, fairPrice, increment, lotClock, nextBid, openPlayers, playerOf, scoreboard, statsOf, teamOf, type TeamStats } from '../engine/rules.ts'
import { send, sendBid, useBidding, useEvent, useNow, useSession } from '../live.ts'
import { Blocked, Chip, Panel, PurseBar, RoleIcon, Tabs, TierMark, TopBar, tint, useAwake, useConfirm, useKeys } from '../ui/common.tsx'
import { Board } from '../ui/Board.tsx'
import { Leaderboard, Upcoming } from '../ui/tables.tsx'

/** Player, price and time, kept beside the bid button on small screens where the scoreboard scrolls away. */
function PadClock({ ev }: { ev: AuctionEvent }) {
  const now = useNow(100), lot = ev.lot
  if (!lot || (lot.phase !== 'open' && lot.phase !== 'bidding')) return null
  const { left, share } = lotClock(ev, now), top = lot.bids.at(-1)
  return <div className="padclock" data-hot={share < 0.3}><span>{playerOf(ev, lot.playerId).name}</span>{top && <><Chip ev={ev} id={top.team} /><b>{cr(top.amount)}</b></>}<strong>{Math.ceil(left / 1000)}s</strong><i style={{ transform: `scaleX(${share})` }} /></div>
}
const CLOSED = { setup: 'Starting soon', live: 'Next player soon', paused: 'Paused', timeout: 'Time-out', nominating: 'Nominations open', complete: 'Auction complete' } as const

function BidPad({ ev, id, canBid }: { ev: AuctionEvent; id: string; canBid: boolean }) {
  const lot = ev.lot, next = nextBid(ev), real = bidBlock(ev, id), why = real ?? (canBid ? null : 'View only'), limit = lot?.limits[id]
  const steps = useMemo(() => { const out = [next]; for (let i = 0; i < 2; i++) out.push(out[out.length - 1] + increment(out[out.length - 1])); return out }, [next])
  const tone = lot ? bidTone(ev, id, next) : 'ok'
  const busy = useBidding(), s = statsOf(ev, id), top = lot?.bids.at(-1), open = real !== 'Closed' && !!lot
  const won = lot?.phase === 'sold' && top?.team === id
  const outbid = open && canBid && top && top.team !== id && lot.bids.some((b) => b.team === id) ? teamOf(ev, top.team).name : ''
  const label = busy ? 'Sending' : why === 'Leading' ? 'You lead' : won ? `You won ${playerOf(ev, lot.playerId).name}` : why === 'Closed' || !lot ? CLOSED[ev.status] : why ?? `Bid ${cr(next)} Cr`
  const sub = !open || busy ? '' : outbid ? `Outbid by ${outbid}` : why !== 'Leading' && teamOf(ev, id).shortlist.includes(lot.playerId) ? 'On your shortlist' : ''
  const price = real === 'Leading' ? top!.amount : next, after = s.purse - price
  const leaves = !open || limit?.block || (real && real !== 'Leading') ? '' : s.slots === 1 ? 'Completes your squad' : `Leaves ${cr(after)} for ${s.slots - 1} slot${s.slots === 2 ? '' : 's'}`
  useKeys(canBid, (k) => { if (k === 'b' && !why && !busy) sendBid(id, next) })
  // A short buzz on phones that support it, so a bidder can look at the room.
  const was = useRef({ outbid, won })
  useEffect(() => { if (canBid && ((outbid && !was.current.outbid) || (won && !was.current.won))) navigator.vibrate?.(won ? [80, 60, 80] : 180); was.current = { outbid, won } }, [outbid, won, canBid])
  return (
    <div className="bidpad" data-outbid={!!outbid} data-state={busy ? 'send' : won || real === 'Leading' ? 'lead' : why === 'View only' ? 'closed' : why === 'Closed' || !lot ? 'closed' : why ? 'stop' : tone}>
      <PadClock ev={ev} />
      <button className="bidbtn" disabled={!!why || busy} onClick={() => sendBid(id, next)}>{!why && !busy && <Hand />}<span>{label}{sub && <small>{sub}</small>}</span>{!why && !busy && <kbd>B</kbd>}</button>
      <div className="jumps">{lot && steps.slice(1).map((a) => <button key={a} className="btn" disabled={!!why || busy || a > (limit?.max ?? 0)} onClick={() => sendBid(id, a)}>{cr(a)}</button>)}</div>
      <div className="maxbid"><span>Max bid</span><strong>{!limit || why === 'Closed' ? '–' : limit.block ? <Blocked why={limit.block} /> : cr(limit.max)}</strong>{leaves && <em data-tight={bidTone(ev, id, price) === 'tight'}>{leaves}</em>}</div>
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
  const [role, setRole] = useState<Role | ''>(''), [tier, setTier] = useState(''), [q, setQ] = useState(''), [mine, setMine] = useState(false), [hide, setHide] = useState(true)
  const t = teamOf(ev, id), nominate = ev.status === 'nominating', full = statsOf(ev, id).slots === 0
  const rows = ev.players.filter((p) => (nominate ? p.status === 'unsold' : !hide || p.status !== 'sold') && (!role || p.role === role) && (!tier || p.tier === tier) && (!mine || t.shortlist.includes(p.id)) && p.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.points - a.points)
  return (
    <>
      <div className="filters">
        <input type="search" placeholder="Search players" aria-label="Search players" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)}><option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[ev.skin][r]}</option>)}</select>
        <select aria-label="Tier" value={tier} onChange={(e) => setTier(e.target.value)}><option value="">All tiers</option>{TIERS.map((x) => <option key={x}>{x}</option>)}</select>
        <button className="btn small" aria-pressed={mine} onClick={() => setMine(!mine)}><Star />Shortlist {t.shortlist.length}</button>
        {!nominate && <button className="btn small" aria-pressed={hide} onClick={() => setHide(!hide)}>Hide sold</button>}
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
  const { armed, press } = useConfirm()
  useAwake()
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
            <button className="btn wide" disabled={ev.status !== 'live' || out < 1 || !canBid} data-armed={armed === 'timeout'} onClick={() => press('timeout', () => send({ type: 'timeout', team: id }))}><Timer />{armed === 'timeout' ? 'Press again to stop the clock' : 'Time-out'}<span className="count">{out} left</span></button>
          </Panel>
          <Panel title="Rivals"><table className="rivals"><thead><tr><th>Team</th><th className="n">Purse</th><th className="n">Slots</th><th className="n">Max</th></tr></thead><tbody>{ev.teams.filter((t) => t.id !== id).map((t) => { const r = statsOf(ev, t.id), l = ev.lot?.limits[t.id]; return <tr key={t.id} data-lead={ev.lot?.bids[ev.lot.bids.length - 1]?.team === t.id} style={tint(t.color)}><td><Chip ev={ev} id={t.id} name /></td><td className="n">{cr(r.purse)}</td><td className="n">{r.slots}</td><td className="n">{!l || l.block ? '–' : cr(l.max)}</td></tr> })}</tbody></table></Panel>
          <Panel title="Next up" className="fill" extra={next && <span className="count"><Star size={13} />{playerOf(ev, next).name} in {ev.queue.indexOf(next) + 1}</span>}><Upcoming ev={ev} count={10} team={id} /></Panel>
        </aside>
      </main>
    </div>
  )
}
