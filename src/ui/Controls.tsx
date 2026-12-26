import { useEffect } from 'react'
import { Gavel, Pause, Play, SkipForward, Undo2, X } from 'lucide-react'
import type { AuctionEvent } from '../engine/types.ts'
import { lotKey } from '../engine/reducer.ts'
import { send } from '../live.ts'
import { Switch } from './common.tsx'

export function Controls({ ev, keys }: { ev: AuctionEvent; keys?: boolean }) {
  const bidding = ev.status === 'live' && (ev.lot?.phase === 'open' || ev.lot?.phase === 'bidding')
  const between = ev.status === 'live' && !bidding
  const hasBid = !!ev.lot?.bids.length
  const main = ev.status === 'setup' ? { label: 'Start auction', icon: <Play />, run: () => send({ type: 'start' }) }
    : ev.status === 'paused' ? { label: 'Resume', icon: <Play />, run: () => send({ type: 'resume' }) }
    : ev.status === 'timeout' ? { label: 'End time-out', icon: <Play />, run: () => send({ type: 'endTimeout' }) }
    : ev.status === 'nominating' ? { label: 'Start accelerated round', icon: <SkipForward />, run: () => send({ type: 'accelerate' }) }
    : ev.status === 'complete' ? { label: 'Auction complete', icon: null, run: null }
    : between ? { label: 'Next player', icon: <SkipForward />, run: () => send({ type: 'next' }) }
    : hasBid ? { label: 'Sell now', icon: <Gavel />, run: () => send({ type: 'hammer', seen: lotKey(ev) }) }
    : { label: 'Mark unsold', icon: <X />, run: () => send({ type: 'hammer', seen: lotKey(ev) }) }
  const toggle = () => send({ type: ev.status === 'paused' ? 'resume' : 'pause' })

  useEffect(() => {
    if (!keys) return
    const on = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,select,textarea,button,a,dialog')) return
      const k = e.key.toLowerCase()
      if (k === ' ') { e.preventDefault(); toggle() }
      if (k === 's' && hasBid && bidding) send({ type: 'hammer', seen: lotKey(ev) })
      if (k === 'n' && between) send({ type: 'next' })
      if (k === 'u') send({ type: 'undo', seen: lotKey(ev) })
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  })
  return (
    <div className="controls">
      <button className="btn primary" disabled={!main.run} onClick={() => main.run?.()}>{main.icon}{main.label}{keys && ev.status === 'live' && (hasBid || between) && <kbd>{between ? 'N' : 'S'}</kbd>}</button>
      <div className="pair">
        <button className="btn" disabled={ev.status !== 'live'} onClick={toggle}><Pause />Pause{keys && <kbd>Space</kbd>}</button>
        <button className="btn" disabled={ev.status !== 'live' && ev.status !== 'paused'} onClick={() => send({ type: 'undo', seen: lotKey(ev) })}><Undo2 />{bidding && hasBid ? 'Undo bid' : 'Undo sale'}{keys && <kbd>U</kbd>}</button>
      </div>
      <div className="switches">
        <Switch label="Fast mode" on={ev.fast} onChange={(fast) => send({ type: 'set', patch: { fast } })} />
        <Switch label="Auto next" on={ev.autoNext} onChange={(autoNext) => send({ type: 'set', patch: { autoNext } })} />
        <Switch label="Scores on screen" on={ev.screen === 'leaderboard'} onChange={(v) => send({ type: 'set', patch: { screen: v ? 'leaderboard' : 'auction' } })} />
      </div>
    </div>
  )
}
