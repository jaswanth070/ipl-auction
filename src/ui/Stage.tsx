import type { ReactNode } from 'react'
import type { AuctionEvent } from '../engine/types.ts'
import { CATEGORY_NAMES, ROLE_ONE, canOffer, clockText, cr, lotClock, playerOf, revealed, teamOf, topOffers } from '../engine/rules.ts'
import { useNow } from '../live.ts'
import { BigName, Chip, Cutout, Face, RoleIcon, tint } from './common.tsx'

const IDLE = { setup: 'Starting soon', live: 'Next player', paused: 'Paused', break: 'Time break', complete: 'Auction finished' } as const

export function Clock({ ev }: { ev: AuctionEvent }) {
  const now = useNow(200)
  if (ev.status === 'break') return <div className="clock"><p>Time break</p><strong>{clockText(Math.max(0, ev.breakEnds! - now))}</strong><p>{teamOf(ev, ev.breakTeam!).name}</p></div>
  if (ev.lot?.phase !== 'bidding') return ev.status === 'paused' ? <div className="clock"><strong className="word">Paused</strong></div> : null
  const { left } = lotClock(ev, now)
  return <div className="clock" data-low={left < 30000}><p>{ev.status === 'paused' ? 'Paused' : 'Time left'}</p>{left > 0 ? <strong>{clockText(left)}</strong> : <strong className="word">Time up</strong>}</div>
}

/** One dot for each team. It fills when the team has answered. The amount is not in the page, because the server has not sent it. */
export function Dots({ ev }: { ev: AuctionEvent }) {
  const lot = ev.lot!, able = canOffer(ev)
  return <ul className="dots">{ev.teams.map((t) => { const out = !able.includes(t.id), sent = lot.submitted.includes(t.id); return (
    <li key={t.id} style={tint(t.color)} data-sent={sent} data-out={out}><i /><b>{t.name}</b><span>{out ? 'Not bidding' : sent ? 'Bid is in' : 'Waiting'}</span></li>
  ) })}</ul>
}

/** The reveal. Highest at the top, opened from the bottom so the winner comes last. */
export function Reveal({ ev }: { ev: AuctionEvent }) {
  const now = useNow(100), lot = ev.lot!, rows = lot.results!, { shown, done } = revealed(lot, now), top = topOffers(lot)
  if (!rows.length) return <div className="reveal"><p className="nobody">Nobody bid</p></div>
  return (
    <ol className="reveal" aria-live="polite">{rows.map((o, i) => { const open = i >= rows.length - shown, t = teamOf(ev, o.team); return (
      <li key={o.team} style={tint(t.color)} data-open={open} data-win={done && top.some((x) => x.team === o.team)}>
        <span>{rows.filter((x) => x.amount > o.amount).length + 1}</span><b>{t.name}</b>{open ? <strong>{o.amount ? <>{cr(o.amount)}<small>Cr</small></> : 'No bid'}</strong> : <strong className="hid" aria-label="Hidden">•••</strong>}
      </li>
    ) })}</ol>
  )
}

/** The player on sale, the money and the time. The auctioneer and the public see the same thing. */
export function Stage({ ev, idle, dots = true }: { ev: AuctionEvent; idle?: ReactNode; dots?: boolean }) {
  const lot = ev.lot
  if (!lot || ev.status === 'complete' || (ev.status === 'break' && lot.phase !== 'bidding')) return <section className="stage idle">{ev.status === 'break' ? <Clock ev={ev} /> : idle && ev.status === 'live' ? idle : <h1>{IDLE[ev.status]}</h1>}</section>
  const p = playerOf(ev, lot.playerId), top = lot.bids.at(-1), team = top && teamOf(ev, top.team), base = ev.rules.base[p.tier], tie = lot.among
  const revealing = lot.phase === 'revealed', collecting = lot.phase === 'bidding' && lot.sealed
  return (
    <section className="stage" data-phase={lot.phase} data-sealed={lot.sealed} style={team && tint(team.color)}>
      <div className="art"><Cutout p={p} />{(lot.phase === 'sold' || lot.phase === 'unsold') && <b className="stamp">{lot.phase === 'sold' ? 'Sold' : 'Unsold'}</b>}</div>
      <div className="who">
        <p><b className="no">No. {p.no}</b>{p.tier === 'A*' && <b className="marquee">{CATEGORY_NAMES[ev.skin].MQ}</b>}</p>
        <BigName name={p.name} />
        <dl><div><dt>Plays as</dt><dd><RoleIcon role={p.role} size={22} />{ROLE_ONE[ev.skin][p.role]}</dd></div><div><dt>Tier</dt><dd><b className="tbox">{p.tier}</b></dd></div><div><dt>Points</dt><dd>{p.points}</dd></div><div><dt>Base price</dt><dd>{cr(base)} Cr</dd></div></dl>
      </div>
      {revealing ? <Reveal ev={ev} /> : (
        <div className="money">
          {lot.phase === 'unsold' ? <><p>Base price {cr(base)} Cr</p><strong className="word">No bids</strong></> : collecting ? <>
            <p>{tie ? `Tie at ${cr(lot.floor!)} Cr` : 'Sealed bids'}</p>
            <strong>{lot.submitted.length}<small>of {canOffer(ev).length} in</small></strong>
            <p className="holder">{tie ? 'Tied teams bid again' : 'Amounts stay hidden'}</p>
          </> : <>
            <p>{lot.phase === 'sold' ? 'Sold for' : top ? 'Current bid' : 'Bidding starts at'}</p>
            <strong key={top?.amount}>{cr(top?.amount ?? base)}<small>Cr</small></strong>
            <p className="holder" key={team?.id} data-team={!!team}>{team ? team.name : 'No bids yet'}</p>
          </>}
        </div>
      )}
      <Clock ev={ev} />
      {collecting && dots && <Dots ev={ev} />}
    </section>
  )
}

/** Every number still in the draw, so the auctioneer can call one. */
export function NumberBoard({ ev }: { ev: AuctionEvent }) {
  const { left, again } = ev.numbers!, list = left.length ? left : again
  return (
    <div className="numberboard">
      <h1>{list.length ? 'Call the next number' : 'No players left'}</h1>
      <p>{left.length ? `${left.length} players still to come` : again.length ? 'Only unsold players remain. Any of them can be called again' : 'The auction can be finished'}</p>
      <ol>{list.map((n) => <li key={n}>{n}</li>)}</ol>
    </div>
  )
}
export const LastResult = ({ ev }: { ev: AuctionEvent }) => {
  const sold = ev.players.filter((p) => p.soldAt).sort((a, b) => b.soldAt! - a.soldAt!).slice(0, 4)
  return <ul className="recent" aria-label="Latest sales">{sold.map((p) => <li key={p.id}><Chip ev={ev} id={p.soldTo!} /><Face p={p} /><b className="tbox">{p.tier}</b><span>{p.name}</span><strong>{cr(p.price!)} Cr</strong></li>)}</ul>
}
