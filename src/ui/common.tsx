import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, TriangleAlert, WifiLow } from 'lucide-react'
import type { AuctionEvent, Player, Role } from '../engine/types.ts'
import { photoName, teamOf, type Alert } from '../engine/rules.ts'
import { Guide } from './Guide.tsx'
import type { GuideRole } from './guides.ts'
import { signOut, useSession, useSlow } from '../live.ts'

/** Actions that cannot be taken back need a second press. A double-click does not count as one. */
export function useConfirm() {
  const [armed, setArmed] = useState(''), at = useRef(0)
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(''), 3500); return () => clearTimeout(t) }, [armed])
  const press = (key: string, run: () => void) => {
    if (armed !== key) { at.current = Date.now(); setArmed(key) } else if (Date.now() - at.current > 400) { setArmed(''); run() }
  }
  return { armed, press, cancel: () => setArmed('') }
}
/** Single-key shortcuts. They keep working after a mouse click, and stay out of the way of typing and the guide. */
export function useKeys(on: boolean, press: (key: string) => void) {
  const latest = useRef(press)
  useEffect(() => { latest.current = press })
  useEffect(() => {
    if (!on) return
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || el.closest('input:not([type=checkbox]),select,textarea')) return
      if (e.key === ' ') { if (el.closest('button,a,input')) return; e.preventDefault() }
      latest.current(e.key.toLowerCase())
    }
    const click = () => { const a = document.activeElement; if (a instanceof HTMLElement && a.matches('button,a,input[type=checkbox]') && !a.matches(':focus-visible')) a.blur() }
    addEventListener('keydown', down); addEventListener('click', click)
    return () => { removeEventListener('keydown', down); removeEventListener('click', click) }
  }, [on])
}
/** Stop a phone or laptop from dimming during the auction, where the browser allows it. */
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined, gone = false
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      try { const next = await navigator.wakeLock?.request('screen'); if (gone) void next?.release(); else lock = next } catch { /* low battery or not allowed */ }
    }
    void ask(); document.addEventListener('visibilitychange', ask)
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [])
}

export const tint = (color: string) => ({ '--team': color }) as CSSProperties

export function Chip({ ev, id, name }: { ev: AuctionEvent; id: string; name?: boolean }) {
  const t = teamOf(ev, id)
  return <span className="teamref"><b className="chip" style={tint(t.color)}>{t.code}</b>{name && <span>{t.name}</span>}</span>
}

const GLYPH: Record<Role, ReactNode> = {
  BAT: <path d="M22 3l7 7-13 13-7-7zM9 16l7 7-6 5-6-6zM6 26l-4 4" />,
  WK: <path d="M8 29V17L5 9l3-1 4 7V4h3v9l1-10h3v10l2-8h3l-1 11 4-3 2 2-6 9v5z" />,
  AR: <path d="M20 2l7 7-10 10-7-7zM10 12l7 7-8 8-5-5zM26 21a4.5 4.5 0 100 9 4.5 4.5 0 000-9z" />,
  FST: <path d="M20 6a10 10 0 100 20 10 10 0 000-20zM16 8c4 5 4 11 0 16M2 11h6M1 16h5M2 21h6" />,
  SPN: <path d="M16 8a8 8 0 100 16 8 8 0 000-16zM13 9c3 4 3 10 0 14M4 20a13 13 0 0010 9M28 12A13 13 0 0018 3M18 3l4-1M18 3l2 4M14 29l-4 1M14 29l-2-4" />,
}
export const RoleIcon = ({ role, size = 18 }: { role: Role; size?: number }) => (
  <svg className="roleicon" width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={size > 40 ? 1.4 : 2.2} strokeLinejoin="round" strokeLinecap="round" aria-hidden>{GLYPH[role]}</svg>
)
export const TierMark = ({ tier }: { tier: Player['tier'] }) => <b className="tier" data-tier={tier}>{tier}</b>

const missing = new Set<string>()
/** A photo found by the player's name, so nothing about it has to be stored. Someone without one gets a plain outline. */
function Picture({ name, dir, className }: { name: string; dir: string; className: string }) {
  const [, redraw] = useState(0), src = `${dir}/${photoName(name)}.webp`
  return <span className={className} aria-hidden>{missing.has(src)
    ? <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMin meet"><path fill="currentColor" d="M50 12c13 0 20 10 20 23S61 60 50 60 30 48 30 35s7-23 20-23zM6 100c2-24 16-32 32-35 6 5 18 5 24 0 16 3 30 11 32 35z" /></svg>
    : <img key={src} src={src} alt="" draggable={false} onLoad={(e) => { e.currentTarget.dataset.ready = 'true' }} onError={() => { missing.add(src); redraw((n) => n + 1) }} />}</span>
}
/** The full cut-out, for the player on sale. */
export const Cutout = ({ p }: { p: Player }) => <Picture key={p.id} name={p.name} dir="/players" className="cutout" />
/** Head and shoulders, for lists. */
export const Face = ({ p }: { p: Player }) => <Picture name={p.name} dir="/players/face" className="face" />
/** First name small, the rest large. `--n` is the length of the longest part, which sets the size so any name fits. */
export function BigName({ name }: { name: string }) {
  const [first, ...rest] = name.split(' '), last = rest.join(' ')
  return <h1 className="bigname" style={{ '--n': Math.max((last || first).length, 7) } as CSSProperties}>{last && <small>{first} </small>}{last || first}</h1>
}

export const Alerts = ({ ev, items }: { ev: AuctionEvent; items: Alert[] }) => (
  <ul className="alerts" aria-live="polite">{items.map((a, i) => <li key={i}><TriangleAlert size={16} />{a.team && <Chip ev={ev} id={a.team} />}<span>{a.text}</span></li>)}</ul>
)

const STATUS = { setup: 'Not started', live: 'Live', paused: 'Paused', break: 'Time break', complete: 'Finished' } as const
export function TopBar({ ev, role, guide }: { ev: AuctionEvent; role: ReactNode; guide: GuideRole }) {
  const { user } = useSession(), slow = useSlow()
  return (
    <header className="topbar">
      <Link to="/" className="mark">Bid<i>&amp;</i>Build</Link>
      <span className="evname">{ev.name}</span>
      <span className="status" data-status={ev.status}>{STATUS[ev.status]}</span>
      <div className="grow" />
      {slow && <span className="slow" role="status"><WifiLow size={16} />Slow connection</span>}
      <Guide ev={ev} role={guide} />
      <span className="role">{role}</span>
      <button className="out" title={`Sign out ${user?.name ?? ''}`} aria-label="Sign out" onClick={() => void signOut()}><LogOut size={16} /></button>
    </header>
  )
}
export function Panel({ title, extra, children, className = '' }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'panel ' + className}>{(title || extra) && <header>{title && <h2>{title}</h2>}{extra}</header>}<div className="body">{children}</div></section>
}
export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return <div className="tabs" role="tablist">{options.map(([v, l]) => <button key={v} role="tab" aria-selected={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>
}
export const Switch = ({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) => (
  <label className="switch"><input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /><i />{label}</label>
)
