import { useLayoutEffect, useRef, useState } from 'react'
import { ExternalLink, Gavel, Keyboard, ListOrdered, MonitorPlay, Play, RotateCcw, X } from 'lucide-react'
import type { AuctionEvent } from '../engine/types.ts'
import { send, useEvent } from '../live.ts'
import { TopBar, tint, useAwake, useConfirm } from '../ui/common.tsx'

/** Each screen is the real team page, drawn at this width and shrunk to fit its box. */
const WIDTH = 720

function Wall({ ev }: { ev: AuctionEvent }) {
  const grid = useRef<HTMLDivElement>(null), [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const first = grid.current!.firstElementChild!
    const watch = new ResizeObserver(() => setBox({ w: first.clientWidth, h: first.clientHeight }))
    watch.observe(first)
    return () => watch.disconnect()
  }, [])
  const scale = box.w / WIDTH, lead = ev.lot?.sealed ? undefined : ev.lot?.bids.at(-1)?.team
  return (
    <div className="wall" ref={grid}>{ev.teams.map((t) => (
      <section key={t.id} style={tint(t.color)} data-lead={lead === t.id}>
        {scale > 0 && <iframe title={t.name} src={'/team/' + t.id} style={{ width: WIDTH, height: box.h / scale, transform: `scale(${scale})` }} />}
        <a href={'/team/' + t.id} target="_blank" title={`Open ${t.name} full size`} aria-label={`Open ${t.name} full size`}><ExternalLink size={14} /></a>
      </section>
    ))}</div>
  )
}

export function Practice() {
  const ev = useEvent(), { armed, press } = useConfirm()
  useAwake()
  if (!ev.practice) return (
    <div className="screen">
      <TopBar ev={ev} role="Practice" guide="admin" />
      <main className="practicestart"><section>
        <h1>Practice auction</h1>
        <p>Runs on a copy of {ev.name}, with the same teams, players and settings. Player numbers are different, so the real ones stay secret. The real event is not changed.</p>
        <p>Everyone signed in, and the public view, moves to the practice until you end it.</p>
        <button className="btn primary" onClick={() => send({ type: 'startPractice' })}><Play />Open practice</button>
      </section></main>
    </div>
  )
  return (
    <div className="practice">
      <header>
        <strong>Practice</strong>
        <button className="btn small" data-armed={armed === 'again'} onClick={() => press('again', () => send({ type: 'startPractice' }))}><RotateCcw />{armed === 'again' ? 'Clear and restart?' : 'Restart'}</button>
        <button className="btn small" data-armed={armed === 'end'} onClick={() => press('end', () => send({ type: 'endPractice' }))}><X />{armed === 'end' ? 'End and delete practice?' : 'End practice'}</button>
        <nav><a className="btn small call" href="/console" target="console"><Keyboard />Operator console</a><a className="btn small" href="/auctioneer" target="auctioneer"><Gavel />Auctioneer</a><a className="btn small" href="/live" target="public"><MonitorPlay />Public screen</a><a className="btn small" href="/leaderboard" target="leaderboard"><ListOrdered />Leaderboard</a></nav>
      </header>
      <Wall key={ev.id} ev={ev} />
    </div>
  )
}
