import { useState, type FormEvent } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Check, Lock } from 'lucide-react'
import { ROLES, type AuctionEvent } from '../engine/types.ts'
import { ROLE_NAMES, ROLE_ONE, canOffer, cr, playerOf, statsOf, teamOf, type TeamStats } from '../engine/rules.ts'
import { send, useEvent, useSession } from '../live.ts'
import { BigName, Chip, Cutout, RoleIcon, Tabs, TopBar, tint, useAwake } from '../ui/common.tsx'
import { Clock, Reveal } from '../ui/Stage.tsx'
import { TeamTable } from '../ui/tables.tsx'

/** The only thing a team ever sends. */
function SealedForm({ ev, id, canBid }: { ev: AuctionEvent; id: string; canBid: boolean }) {
  const lot = ev.lot!, limit = lot.limits[id], least = lot.floor ?? ev.rules.base[playerOf(ev, lot.playerId).tier], sent = lot.submitted.includes(id)
  const [text, setText] = useState(''), [change, setChange] = useState(false), amount = Number(text), ok = /^\d*\.?\d{0,2}$/.test(text) && amount >= least && amount <= limit.max && text !== '', live = ev.status === 'live'
  if (!canOffer(ev).includes(id)) return <div className="sealedform"><h2>{lot.among ? 'The tied teams are bidding again' : `You cannot bid for this player: ${limit.block}`}</h2></div>
  if (sent && !change) return (
    <div className="sealedform sent"><h2><Check />{lot.mine === undefined ? 'Your bid is in' : lot.mine === 0 ? 'You chose not to bid' : <>Your bid: {cr(lot.mine)} Cr</>}</h2><p>Only your team can see this. It is shown to everyone when the operator reveals the bids.</p>
      {canBid && live && <button className="btn" onClick={() => { setText(lot.mine ? String(lot.mine) : ''); setChange(true) }}>Change it</button>}</div>
  )
  if (!canBid) return <div className="sealedform"><h2>Waiting for your bidder</h2><p>Your team’s bidder enters the amount on their own screen.</p></div>
  const submit = (e: FormEvent) => { e.preventDefault(); if (ok) { send({ type: 'offer', team: id, amount }); setChange(false) } }
  return (
    <form className="sealedform" onSubmit={submit}>
      <h2><Lock />{lot.among ? `Tie at ${cr(lot.floor!)} Cr. Bid again` : 'Enter your sealed bid'}</h2>
      <div className="money"><i>₹</i><input inputMode="decimal" autoComplete="off" autoFocus aria-label="Your bid in crore" placeholder={String(least)} value={text} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ''))} /><i>Cr</i></div>
      <p data-bad={text !== '' && !ok}>From {cr(least)} to {cr(limit.max)} Cr</p>
      <button className="btn primary huge" disabled={!ok || !live}>{!live ? 'Paused' : ok ? `Send ${cr(amount)} Cr` : 'Send bid'}</button>
      {!lot.among && <button type="button" className="btn" disabled={!live} onClick={() => { send({ type: 'offer', team: id, amount: 0 }); setChange(false) }}>We don’t want this player</button>}
    </form>
  )
}

function Now({ ev, id, canBid }: { ev: AuctionEvent; id: string; canBid: boolean }) {
  const lot = ev.lot
  if (!lot || ev.status === 'complete' || (ev.status === 'break' && lot.phase !== 'bidding')) return <section className="now quiet"><h1>{ev.status === 'setup' ? 'Starting soon' : ev.status === 'complete' ? 'Auction finished' : ev.status === 'break' ? 'Time break' : ev.status === 'paused' ? 'Paused' : 'Waiting for the next player'}</h1></section>
  const p = playerOf(ev, lot.playerId), top = lot.bids.at(-1), limit = lot.limits[id], mine = top?.team === id
  return (
    <section className="now" data-mine={mine} data-phase={lot.phase}>
      <div className="art" style={top && tint(teamOf(ev, top.team).color)}><Cutout p={p} /></div>
      <div className="body">
      <header><div><p>No. {p.no} · {ROLE_ONE[ev.skin][p.role]} · Tier {p.tier} · {p.points} points</p><BigName name={p.name} /></div><Clock ev={ev} /></header>
      {lot.phase === 'revealed' ? <Reveal ev={ev} /> : lot.phase === 'unsold' ? <p className="line">Unsold</p>
        : lot.phase === 'sold' ? <p className="line">{mine ? 'You bought this player for ' : <>Sold to <Chip ev={ev} id={top!.team} name /> for </>}<b>{cr(top!.amount)} Cr</b></p>
        : lot.sealed ? <SealedForm key={lot.playerId + ':' + (lot.floor ?? '')} ev={ev} id={id} canBid={canBid} />
        : <><p className="line">{!top ? <>Starts at <b>{cr(ev.rules.base[p.tier])} Cr</b></> : mine ? <>You lead at <b>{cr(top.amount)} Cr</b></> : <><Chip ev={ev} id={top.team} name /> leads at <b>{cr(top.amount)} Cr</b></>}</p>
          <p className="limit">{limit.block ? `You cannot buy this player: ${limit.block}` : <>You can pay up to <b>{cr(limit.max)} Cr</b>. Raise your paddle to bid.</>}</p></>}
      </div>
    </section>
  )
}

function MyTeam({ ev, s }: { ev: AuctionEvent; s: TeamStats }) {
  return <div className="squad">{ROLES.map((r) => {
    const mine = s.squad.filter((p) => p.role === r).sort((a, b) => b.points - a.points), short = Math.max(0, ev.rules.roleMin[r] - mine.length)
    return <section key={r}><h3><RoleIcon role={r} />{ROLE_NAMES[ev.skin][r]}<span data-short={short > 0}>{short ? `Need ${short} more` : 'Enough'}</span></h3>
      <ul>{mine.map((p) => <li key={p.id} className="card"><b className="tbox">{p.tier}</b><Cutout p={p} /><div><b>{p.name}</b><p>{cr(p.price!)} Cr<small>{p.points} pts</small></p></div></li>)}{Array.from({ length: short }, (_, i) => <li key={i} className="slot"><RoleIcon role={r} size={34} />Needed</li>)}{!mine.length && !short && <li className="slot">Nobody yet</li>}</ul></section>
  })}</div>
}

export function TeamPortal() {
  const { id = '' } = useParams(), ev = useEvent(), team = ev.teams.find((t) => t.id === id), [tab, setTab] = useState<'mine' | 'all'>('mine'), { user } = useSession()
  useAwake()
  if (!team) return <Navigate to="/" replace />
  const s = statsOf(ev, id), canBid = user?.role === 'Admin' || !!user?.canBid
  return (
    <div className="screen flow" style={tint(team.color)}>
      <TopBar ev={ev} guide="team" role={<Chip ev={ev} id={id} name />} />
      <main className="mine">
        <dl className="purse"><div><dt>Money left</dt><dd>{cr(s.purse)}<small>Cr</small></dd></div><div><dt>Players bought</dt><dd>{s.squad.length}<small>of {ev.rules.squad}</small></dd></div><div><dt>Left for each place</dt><dd>{s.slots ? cr(s.purse / s.slots, 1) : '–'}<small>{s.slots ? 'Cr' : ''}</small></dd></div></dl>
        <Now ev={ev} id={id} canBid={canBid} />
        <section className="sheet"><Tabs value={tab} onChange={setTab} options={[['mine', 'My players'], ['all', 'All teams']]} />
          {tab === 'mine' ? <MyTeam ev={ev} s={s} /> : <TeamTable ev={ev} mine={id} />}</section>
      </main>
    </div>
  )
}
