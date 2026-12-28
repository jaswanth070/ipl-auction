import { Gavel, Pause, Play, SkipForward, Undo2, X } from 'lucide-react'
import type { AuctionEvent } from '../engine/types.ts'
import { biddingOpen, lotKey } from '../engine/reducer.ts'
import { bidBlock, isOnline, nextBid } from '../engine/rules.ts'
import { send } from '../live.ts'
import { Switch, useConfirm, useKeys } from './common.tsx'

export function Controls({ ev, keys }: { ev: AuctionEvent; keys?: boolean }) {
  const bidding = ev.status === 'live' && (ev.lot?.phase === 'open' || ev.lot?.phase === 'bidding')
  const between = ev.status === 'live' && !bidding
  const hasBid = !!ev.lot?.bids.length
  const { armed, press, cancel } = useConfirm(), here = ev.teams.filter((t) => isOnline(ev, t.id)).length
  const start = () => send({ type: 'start' })
  const main = ev.status === 'setup' ? { label: armed === 'start' ? `Start with ${here} of ${ev.teams.length} bidders?` : 'Start auction', icon: <Play />, run: () => (here < ev.teams.length ? press('start', start) : start()) }
    : ev.status === 'paused' ? { label: 'Resume', icon: <Play />, run: () => send({ type: 'resume' }) }
    : ev.status === 'timeout' ? { label: 'End time-out', icon: <Play />, run: () => send({ type: 'endTimeout' }) }
    : ev.status === 'nominating' ? { label: 'Start accelerated round', icon: <SkipForward />, run: () => send({ type: 'accelerate' }) }
    : ev.status === 'complete' ? { label: 'Auction complete', icon: null, run: null }
    : between ? { label: 'Next player', icon: <SkipForward />, run: () => send({ type: 'next' }) }
    : hasBid ? { label: 'Sell now', icon: <Gavel />, run: () => send({ type: 'hammer', seen: lotKey(ev) }) }
    : { label: 'Mark unsold', icon: <X />, run: () => send({ type: 'hammer', seen: lotKey(ev) }) }
  // Taking back a bid is routine. Reversing a finished sale is not, so it asks twice.
  const undoSale = !(ev.lot && biddingOpen(ev) && hasBid), canUndo = ev.status === 'live' || ev.status === 'paused'
  const undo = () => {
    if (!canUndo) return
    if (undoSale) press('undo', () => send({ type: 'undo', seen: lotKey(ev) }))
    else if (armed === 'undo') cancel()
    else send({ type: 'undo', seen: lotKey(ev) })
  }
  const toggle = () => send({ type: ev.status === 'paused' ? 'resume' : 'pause' })

  useKeys(!!keys, (k) => {
    if (k === ' ' && (ev.status === 'live' || ev.status === 'paused')) toggle()
    if (k === 's' && hasBid && bidding) send({ type: 'hammer', seen: lotKey(ev) })
    if (k === 'x' && !hasBid && bidding) send({ type: 'hammer', seen: lotKey(ev) })
    if (k === 'n' && between) send({ type: 'next' })
    if (k === 'u') undo()
    const team = /^[1-9]$/.test(k) ? ev.teams[Number(k) - 1] : undefined
    if (team && !bidBlock(ev, team.id)) send({ type: 'bid', team: team.id, amount: nextBid(ev) })
  })
  return (
    <div className="controls">
      <button className="btn primary" data-armed={armed === 'start'} disabled={!main.run} onClick={() => main.run?.()}>{main.icon}{main.label}{keys && ev.status === 'live' && <kbd>{between ? 'N' : hasBid ? 'S' : 'X'}</kbd>}</button>
      <div className="pair">
        <button className="btn" disabled={ev.status !== 'live'} onClick={toggle}><Pause />Pause{keys && <kbd>Space</kbd>}</button>
        <button className="btn" disabled={!canUndo} data-armed={armed === 'undo' && undoSale} onClick={undo}><Undo2 />{!undoSale ? 'Undo bid' : armed === 'undo' ? 'Undo sale?' : 'Undo sale'}{keys && <kbd>U</kbd>}</button>
      </div>
      <div className="switches">
        <Switch label="Fast mode" on={ev.fast} onChange={(fast) => send({ type: 'set', patch: { fast } })} />
        <Switch label="Auto next" on={ev.autoNext} onChange={(autoNext) => send({ type: 'set', patch: { autoNext } })} />
        <Switch label="Scores on screen" on={ev.screen === 'leaderboard'} onChange={(v) => send({ type: 'set', patch: { screen: v ? 'leaderboard' : 'auction' } })} />
      </div>
    </div>
  )
}
