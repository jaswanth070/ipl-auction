import { useEffect, useRef, useState } from 'react'
import { Dices, Eye, Flag, Gavel, Lock, Pause, Play, RotateCcw, Timer, Undo2, X } from 'lucide-react'
import type { AuctionEvent } from '../engine/types.ts'
import { lotKey, undecided } from '../engine/reducer.ts'
import { CATEGORY_NAMES, ROLE_ONE, bidBlock, canOffer, categoryOf, cr, increment, isOnline, minutes, nextBid, playerOf, revealed, statsOf, teamOf, topOffers } from '../engine/rules.ts'
import { send, useEvent, useNow } from '../live.ts'
import { Cutout, Face, TierMark, TopBar, tint, useAwake, useConfirm, useKeys } from '../ui/common.tsx'
import { Clock, Reveal } from '../ui/Stage.tsx'

/** Step 1: type the number the auctioneer called. */
function CallNumber({ ev }: { ev: AuctionEvent }) {
  const [text, setText] = useState(''), no = Number(text), p = text ? ev.players.find((x) => x.no === no) : undefined
  const { left, again } = ev.numbers!, list = left.length ? left : again, ok = !!p && p.status !== 'sold'
  const go = (sealed: boolean) => { if (ok) send({ type: 'intro', no, sealed }) }
  const last = ev.lot && playerOf(ev, ev.lot.playerId), full = ev.teams.every((t) => statsOf(ev, t.id).slots === 0)
  return (
    <div className="work">
      {last && <p className="lastone" style={last.soldTo ? tint(teamOf(ev, last.soldTo).color) : undefined}><b>{last.name}</b>{last.soldTo ? <> sold to <b>{teamOf(ev, last.soldTo).name}</b> for <b>{cr(last.price!)} Cr</b></> : ' went unsold'}</p>}
      <form className="callno" onSubmit={(e) => { e.preventDefault(); go(false) }}>
        <label htmlFor="no">{full ? 'Every squad is full. You can finish the auction' : 'Which number did the auctioneer call?'}</label>
        <div><input id="no" inputMode="numeric" autoComplete="off" autoFocus maxLength={4} value={text} placeholder="No." onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} />
          <button type="button" className="btn" disabled={!list.length} onClick={() => setText(String(list[Math.floor(Math.random() * list.length)]))}><Dices />Pick one at random</button></div>
        <div className="found" data-ok={ok}>{!text ? <p>The player’s name appears here. Nobody else sees it until you start.</p> : !p ? <p>There is no player number {no}</p> : <>
          <div className="foundplayer"><Face key={p.id} p={p} /><div><h1>{p.name}</h1><p>{p.tier === 'A*' && `${CATEGORY_NAMES[ev.skin].MQ} · `}{ROLE_ONE[ev.skin][p.role]} · Tier {p.tier} · {p.points} points · Base {cr(ev.rules.base[p.tier])} Cr</p>
          {p.status === 'sold' ? <p className="bad">Already sold to {teamOf(ev, p.soldTo!).name}</p> : p.status === 'unsold' && <p>Went unsold earlier. You can call this player again.</p>}</div></div></>}</div>
        <div className="go">
          <button className="btn primary huge" disabled={!ok}><Gavel /><span>Open bidding{ok && <small>{minutes(ev.rules.clock[categoryOf(p)])}</small>}</span></button>
          <button type="button" className="btn sealedbtn huge" disabled={!ok} onClick={() => go(true)}><Lock /><span>Sealed bid{ok && <small>{minutes(ev.rules.sealedSecs)}</small>}</span></button>
        </div>
      </form>
    </div>
  )
}

function PlayerLine({ ev }: { ev: AuctionEvent }) {
  const p = playerOf(ev, ev.lot!.playerId), top = ev.lot!.bids.at(-1)
  return <div className="onnow"><Cutout p={p} /><div className="name"><p>No. {p.no} · {ROLE_ONE[ev.skin][p.role]} <TierMark tier={p.tier} /></p><h1>{p.name}</h1></div>
    {!ev.lot!.sealed && <div className="nowbid" style={top && tint(teamOf(ev, top.team).color)}><p>{top ? teamOf(ev, top.team).name : 'Starts at'}</p><strong>{cr(top?.amount ?? ev.rules.base[p.tier])}<small>Cr</small></strong></div>}<Clock ev={ev} /></div>
}

/** Step 2, open bidding: set the amount, then press the team that bid it. */
function Bidding({ ev }: { ev: AuctionEvent }) {
  const lot = ev.lot!, next = nextBid(ev), seen = lotKey(ev), top = lot.bids.at(-1), base = ev.rules.base[playerOf(ev, lot.playerId).tier]
  const [text, setText] = useState(String(next)), amount = Number(text), valid = /^\d*\.?\d{0,2}$/.test(text) && text !== '' && Number.isFinite(amount) && (top ? amount > top.amount : amount >= base)
  const { armed, press } = useConfirm(), live = ev.status === 'live'
  useEffect(() => setText(String(next)), [next, lot.playerId])
  const step = (up: boolean) => { const v = Number(text) || next; setText(String(Math.round((up ? v + increment(v) : Math.max(next, v - increment(v - 0.01))) * 100) / 100)) }
  const bid = (team: string) => { if (live && valid && top?.team !== team && !bidBlock(ev, team, amount)) send({ type: 'bid', team, amount }) }
  useKeys(true, (k) => { const t = /^[1-9]$/.test(k) && ev.teams[Number(k) - 1]; if (t) bid(t.id); else if (k === '+' || k === '=' || k === 'arrowup') step(true); else if (k === '-' || k === 'arrowdown') step(false) })
  return (
    <div className="work">
      <PlayerLine ev={ev} />
      <div className="amount"><label htmlFor="amt">1. Bid amount</label><button className="btn" aria-label="Lower" disabled={amount <= next} onClick={() => step(false)}>−</button>
        <span><i>₹</i><input id="amt" inputMode="decimal" autoComplete="off" value={text} data-bad={!valid} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /><i>Cr</i></span>
        <button className="btn" aria-label="Higher" onClick={() => step(true)}>+</button></div>
      <p className="steplabel">2. Press the team that bid it</p>
      <div className="teampad">{ev.teams.map((t, i) => { const leads = top?.team === t.id, l = lot.limits[t.id], why = l.block ?? (amount > l.max ? `Can pay up to ${cr(l.max)} Cr` : null); return (
        <button key={t.id} style={tint(t.color)} data-lead={leads} disabled={!live || !valid || leads || !!why} onClick={() => bid(t.id)}><kbd>{i + 1}</kbd><b>{t.name}</b><span>{leads ? `Leads at ${cr(top.amount)} Cr` : why ?? `Can pay up to ${cr(l.max)} Cr`}</span></button>
      ) })}</div>
      <div className="decide">
        {top ? <button className="btn primary huge" disabled={!live} onClick={() => send({ type: 'sell', seen })}><Gavel /><span>Sold to {teamOf(ev, top.team).name}<small>{cr(top.amount)} Cr</small></span></button>
          : <button className="btn huge" disabled={!live} data-armed={armed === 'unsold'} onClick={() => press('unsold', () => send({ type: 'unsold', seen }))}><X /><span>{armed === 'unsold' ? 'Press again: unsold' : 'Nobody bid: unsold'}</span></button>}
        {top ? <button className="btn" onClick={() => send({ type: 'undo', seen })}><Undo2 />Undo last bid</button> : <>
          <button className="btn" disabled={!live} onClick={() => send({ type: 'mode', sealed: true, seen })}><Lock />Change to sealed bid</button>
          <button className="btn" onClick={() => send({ type: 'cancel', seen })}><RotateCcw />Wrong player</button></>}
      </div>
    </div>
  )
}

/** Step 2, sealed: wait for the dots, then reveal. */
function Sealed({ ev }: { ev: AuctionEvent }) {
  const lot = ev.lot!, seen = lotKey(ev), now = useNow(200), able = canOffer(ev), missing = able.filter((t) => !lot.submitted.includes(t)).length, live = ev.status === 'live'
  const { armed, press } = useConfirm(), top = topOffers(lot), { done } = revealed(lot, now)
  if (lot.phase === 'revealed') return (
    <div className="work"><PlayerLine ev={ev} /><Reveal ev={ev} />
      <div className="decide">{!done ? <p className="steplabel">Revealing on every screen</p> : !top.length ? <button className="btn huge" disabled={!live} onClick={() => send({ type: 'unsold', seen })}><X /><span>Nobody bid: unsold</span></button>
        : top.length === 1 ? <button className="btn primary huge" disabled={!live} onClick={() => send({ type: 'sell', seen })}><Gavel /><span>Sold to {teamOf(ev, top[0].team).name}<small>{cr(top[0].amount)} Cr</small></span></button>
        : <><button className="btn primary huge" disabled={!live} onClick={() => send({ type: 'rebid', seen })}><Lock /><span>It’s a tie: tied teams bid again</span></button>
          {top.map((o) => <button key={o.team} className="btn" disabled={!live} data-armed={armed === o.team} onClick={() => press(o.team, () => send({ type: 'sell', seen, team: o.team }))}>{armed === o.team ? 'Press again: give to' : 'Give to'} {teamOf(ev, o.team).name}</button>)}</>}</div></div>
  )
  return (
    <div className="work">
      <PlayerLine ev={ev} />
      <p className="steplabel">{lot.among ? `Tied at ${cr(lot.floor!)} Cr. These teams bid again on their own screens` : 'Teams enter their bids on their own screens'}</p>
      <div className="teampad waiting">{ev.teams.map((t) => { const sent = lot.submitted.includes(t.id), out = !able.includes(t.id); return (
        <div key={t.id} style={tint(t.color)} data-sent={sent} data-out={out}><i /><b>{t.name}</b><span>{out ? lot.limits[t.id].block ?? 'Not in the tie' : sent ? 'Bid is in' : isOnline(ev, t.id) ? 'Waiting' : 'Not signed in'}</span></div>
      ) })}</div>
      <div className="decide">
        <button className="btn primary huge" disabled={!live} data-armed={armed === 'reveal'} onClick={() => (missing ? press('reveal', () => send({ type: 'reveal', seen })) : send({ type: 'reveal', seen }))}><Eye /><span>{armed === 'reveal' ? `Reveal without ${missing} team${missing > 1 ? 's' : ''}?` : 'Reveal the bids'}<small>{lot.submitted.length} of {able.length} in</small></span></button>
        {!lot.among && <button className="btn" disabled={!live} data-armed={armed === 'open'} onClick={() => (lot.submitted.length ? press('open', () => send({ type: 'mode', sealed: false, seen })) : send({ type: 'mode', sealed: false, seen }))}><Gavel />{armed === 'open' ? 'Throw these bids away?' : 'Change to open bidding'}</button>}
        <button className="btn" data-armed={armed === 'cancel'} onClick={() => press('cancel', () => send({ type: 'cancel', seen }))}><RotateCcw />{armed === 'cancel' ? 'Take the player back?' : 'Wrong player'}</button>
      </div>
    </div>
  )
}

function Side({ ev }: { ev: AuctionEvent }) {
  const { armed, press } = useConfirm(), live = ev.status === 'live', up = undecided(ev), dialog = useRef<HTMLDialogElement>(null)
  const canUndo = (live || ev.status === 'paused') && !up && (ev.lot || ev.players.some((p) => p.soldAt && !p.filled))
  const open = ev.teams.reduce((n, t) => n + statsOf(ev, t.id).slots, 0)
  return (
    <aside className="side">
      {ev.status !== 'setup' && ev.status !== 'complete' && <section><h2>Auction</h2>
        <button className="btn" disabled={!live && ev.status !== 'paused'} onClick={() => send({ type: live ? 'pause' : 'resume' })}>{ev.status === 'paused' ? <><Play />Resume</> : <><Pause />Pause</>}</button>
        {ev.rules.breaks && <button className="btn" disabled={!live} onClick={() => dialog.current!.showModal()}><Timer />Time break</button>}
        <button className="btn" disabled={!canUndo} data-armed={armed === 'undo'} onClick={() => press('undo', () => send({ type: 'undo', seen: lotKey(ev) }))}><Undo2 />{armed === 'undo' ? 'Press again to undo' : 'Undo last result'}</button>
        <button className="btn" disabled={up || ev.status === 'break'} data-armed={armed === 'finish'} onClick={() => press('finish', () => send({ type: 'finish' }))}><Flag />{armed === 'finish' ? 'Press again to finish' : 'Finish auction'}</button>
        {armed === 'finish' && open > 0 && <p>{open} places are still empty.{ev.rules.fillSquads && ' They will be filled at base price.'}</p>}
      </section>}
      <section><h2>Public screen shows</h2><div className="seg" role="group">
        <button aria-pressed={ev.screen === 'auction'} onClick={() => send({ type: 'set', patch: { screen: 'auction' } })}>Auction</button><button aria-pressed={ev.screen === 'leaderboard'} onClick={() => send({ type: 'set', patch: { screen: 'leaderboard' } })}>Leaderboard</button></div></section>
      <section className="grow"><h2>Money left</h2><ul className="moneylist">{ev.teams.map((t) => { const s = statsOf(ev, t.id); return <li key={t.id}><i style={tint(t.color)} /><span>{t.name}</span><small>{s.squad.length}/{ev.rules.squad}</small><b>{cr(s.purse)}</b></li> })}</ul></section>
      <dialog ref={dialog}><h2>Which team asked for a break?</h2><p>Up to {minutes(ev.rules.breakSecs)}. You can end it sooner.</p>
        <div className="pick">{ev.teams.map((t) => { const left = ev.rules.breakCount - t.breaksUsed; return <button key={t.id} className="btn" disabled={left < 1} onClick={() => { send({ type: 'break', team: t.id }); dialog.current!.close() }}><i style={tint(t.color)} />{t.name}<small>{Math.max(0, left)} left</small></button> })}</div>
        <footer><button className="btn" onClick={() => dialog.current!.close()}>Cancel</button></footer></dialog>
    </aside>
  )
}

export function Operator() {
  const ev = useEvent(), { armed, press } = useConfirm()
  useAwake()
  return (
    <div className="screen">
      <TopBar ev={ev} role="Console operator" guide="operator" />
      <main className="desk">
        {ev.status === 'setup' ? <div className="work mid"><h1>{ev.name}</h1><p>{ev.teams.length} teams, {ev.players.length} players. Settings lock when you start.</p><button className="btn primary huge" data-armed={armed === 'start'} onClick={() => press('start', () => send({ type: 'start' }))}><Play /><span>{armed === 'start' ? 'Press again to start' : 'Start auction'}</span></button></div>
          : ev.status === 'complete' ? <div className="work mid"><h1>Auction finished</h1><button className="btn" data-armed={armed === 'reopen'} onClick={() => press('reopen', () => send({ type: 'reopen' }))}><RotateCcw />{armed === 'reopen' ? 'Press again to reopen' : 'Finished by mistake? Reopen'}</button></div>
          : ev.status === 'break' ? <div className="work mid"><Clock ev={ev} /><button className="btn primary huge" onClick={() => send({ type: 'endBreak' })}><Play /><span>End the break</span></button></div>
          : ev.status === 'paused' && !undecided(ev) ? <div className="work mid"><h1>Paused</h1><button className="btn primary huge" onClick={() => send({ type: 'resume' })}><Play /><span>Resume</span></button></div>
          : !undecided(ev) ? <CallNumber key={ev.lot?.playerId ?? ''} ev={ev} /> : ev.lot!.sealed ? <Sealed ev={ev} /> : <Bidding ev={ev} />}
        <Side ev={ev} />
      </main>
    </div>
  )
}
