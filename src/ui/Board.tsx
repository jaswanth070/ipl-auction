import type { AuctionEvent } from '../engine/types.ts'
import { ROLE_ONE, cr, fairPrice, playerOf, setName, teamOf } from '../engine/rules.ts'
import { useNow } from '../live.ts'
import { RoleIcon, tint } from './common.tsx'

const IDLE = { setup: 'Starting soon', live: 'Next player', paused: 'Paused', timeout: 'Time-out', nominating: 'Nominations open', complete: 'Auction complete' } as const

/** The scoreboard. Every role sees this same object. */
export function Board({ ev, big }: { ev: AuctionEvent; big?: boolean }) {
  const now = useNow(100), lot = ev.lot
  if (!lot) return <div className={'board idle' + (big ? ' big' : '')}><strong>{IDLE[ev.status]}</strong></div>
  const p = playerOf(ev, lot.playerId), top = lot.bids[lot.bids.length - 1], team = top && teamOf(ev, top.team)
  const bidding = lot.phase === 'open' || lot.phase === 'bidding'
  const left = ev.status === 'live' ? Math.max(0, lot.deadline - now) : ev.heldMs
  const share = Math.min(1, left / lot.window)
  const call = ev.status === 'timeout' ? 'Time-out' : ev.status === 'paused' ? 'Paused' : lot.phase === 'sold' ? 'Sold' : lot.phase === 'unsold' ? 'Unsold'
    : lot.phase === 'open' ? 'Open' : share < 0.3 ? 'Going twice' : share < 0.6 ? 'Going once' : 'Bidding'
  const secs = ev.status === 'timeout' ? Math.max(0, Math.ceil((ev.timeoutEnds! - now) / 1000)) : Math.ceil(left / 1000)
  return (
    <div className={'board' + (big ? ' big' : '')} data-phase={lot.phase} data-hot={bidding && ev.status === 'live' && share < 0.3 && lot.phase === 'bidding'} style={team && tint(team.color)}>
      <div className="who">
        <div className="glyph"><RoleIcon role={p.role} size={big ? 120 : 64} /></div>
        <div>
          <p className="set">{setName(ev, p)}, player {ev.lotsPlayed + (bidding ? 1 : 0)}</p>
          <h1>{p.name}</h1>
          <dl>
            <div><dt>Role</dt><dd>{ROLE_ONE[ev.skin][p.role]}</dd></div><div><dt>Tier</dt><dd>{p.tier}</dd></div>
            <div><dt>Points</dt><dd>{p.points}</dd></div><div><dt>Base</dt><dd>{cr(ev.rules.base[p.tier])}</dd></div><div><dt>Fair</dt><dd>{cr(fairPrice(p.points), 1)}</dd></div>
          </dl>
        </div>
      </div>
      <div className="bid">
        <p>{top ? (lot.phase === 'sold' ? 'Sold for' : 'Current bid') : 'Base price'}</p>
        <strong key={top?.amount ?? 0} data-none={!top}>{cr(top?.amount ?? ev.rules.base[p.tier])}<small>Cr</small></strong>
        <div className="leader">{team ? <><b>{team.code}</b>{team.name}</> : <span>No bids</span>}</div>
      </div>
      <div className="clock">
        <p>{call}</p>
        <strong>{bidding || ev.status === 'timeout' ? secs : ''}</strong>
        {ev.status === 'timeout' && <p>{teamOf(ev, ev.timeoutTeam!).name}</p>}
      </div>
      <i className="fuse" style={{ transform: `scaleX(${bidding ? share : 0})` }} />
    </div>
  )
}
