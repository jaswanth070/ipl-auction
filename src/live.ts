import { useEffect, useState, useSyncExternalStore } from 'react'
import type { AuctionEvent, EventSummary, User } from './engine/types.ts'
import type { Request } from '../server/access.ts'

export interface Meta { events: EventSummary[]; users: User[]; lan: string[] }
interface State { ready: boolean; user: User | null; setup: boolean; link: 'connecting' | 'open' | 'lost'; event: AuctionEvent | null; meta: Meta; notice: { n: number; text: string }; bidding: number; slow: boolean }

let state: State = { ready: false, user: null, setup: false, link: 'connecting', event: null, meta: { events: [], users: [], lan: [] }, notice: { n: 0, text: '' }, bidding: 0, slow: false }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const useLive = <T>(pick: (s: State) => T) => useSyncExternalStore(subscribe, () => pick(state))

export const useSession = () => { const ready = useLive((s) => s.ready), user = useLive((s) => s.user), setup = useLive((s) => s.setup); return { ready, user, setup } }
export const useLink = () => useLive((s) => s.link)
/** True from pressing Bid until the server answers. */
export const useBidding = () => useLive((s) => s.bidding > 0)
export const useSlow = () => useLive((s) => s.slow)
export const useMeta = () => useLive((s) => s.meta)
export const useNotice = () => useLive((s) => s.notice)
export const useMaybeEvent = () => useLive((s) => s.event)
/** Only for screens drawn after the event has arrived. */
export const useEvent = () => useLive((s) => s.event)!

export const notify = (text: string) => set({ notice: { n: state.notice.n + 1, text } })

/* ---------- Server time ---------- */
let offset = 0, samples: { rtt: number; offset: number }[] = []
export const serverNow = () => Date.now() + offset
export function useNow(ms = 200) {
  const [now, tick] = useState(serverNow)
  useEffect(() => { const t = setInterval(() => tick(serverNow()), ms); return () => clearInterval(t) }, [ms])
  return now
}

/* ---------- Connection ---------- */
let ws: WebSocket | null = null, wait = 500, heard = 0, retry = 0
function connect() {
  clearTimeout(retry)
  if (ws) { ws.onclose = null; ws.close() }
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
  ws = socket
  heard = Date.now()
  const ping = () => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'ping', sent: Date.now() })) }
  socket.onopen = () => { wait = 500; samples = []; for (let i = 0; i < 4; i++) setTimeout(ping, i * 150) }
  const beat = setInterval(() => { if (Date.now() - heard > 12000) socket.close(); else ping() }, 4000)
  socket.onmessage = ({ data }) => {
    heard = Date.now()
    const m = JSON.parse(data)
    if (m.t === 'pong') {
      const rtt = Date.now() - m.sent
      samples = [...samples, { rtt, offset: m.now + rtt / 2 - Date.now() }].slice(-8)
      if (state.slow !== rtt > 800) set({ slow: rtt > 800 })
      offset = samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset
    } else if (m.t === 'ev') {
      if (!samples.length) offset = m.now - Date.now()
      const event = { ...(m.full ? {} : state.event), ...m.patch }
      for (const k of m.drop) delete event[k]
      set({ event, link: 'open', ...(m.patch.lot || m.full ? { bidding: 0 } : {}) })
    } else if (m.t === 'me') set({ user: m.user })
    else if (m.t === 'meta') set({ meta: m })
    else if (m.t === 'no') { if (m.id === state.bidding) set({ bidding: 0 }); notify(m.why) }
  }
  socket.onclose = ({ code }) => {
    clearInterval(beat)
    if (code === 4401) { set({ user: null, link: 'connecting' }); connect(); return }
    set({ link: 'lost', bidding: 0, slow: false })
    retry = window.setTimeout(connect, wait + Math.random() * 300)
    wait = Math.min(wait * 2, 5000)
  }
}
let sent = 0
export function send(c: Request) {
  if (state.link !== 'open' || ws?.readyState !== WebSocket.OPEN) { notify('Not connected'); return 0 }
  ws.send(JSON.stringify({ t: 'cmd', id: ++sent, c }))
  return sent
}
/** One bid at a time, so a double press cannot send two. */
export function sendBid(team: string, amount: number) {
  if (state.bidding) return
  const id = send({ type: 'bid', team, amount })
  if (!id) return
  set({ bidding: id })
  setTimeout(() => { if (state.bidding === id) set({ bidding: 0 }) }, 4000)
}

/* ---------- Accounts ---------- */
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try { res = await fetch('/api' + path, { method, headers: body === undefined && method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify(body ?? {}) }) } catch { throw new Error('Cannot reach the server') }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error ?? 'Cannot reach the server')
  return out as T
}
/** Sign in, set up or accept an invite, then reconnect as that person. */
export async function enter(path: '/login' | '/setup' | '/join', body: unknown) {
  const { user } = await api<{ user: User }>('POST', path, body)
  set({ user, setup: false, event: null }); connect()
}
export async function signOut() { await api('POST', '/logout'); set({ user: null, event: null, meta: { events: [], users: [], lan: [] } }); connect() }

export async function begin() {
  try { const me = await api<{ user: User | null; setup: boolean }>('GET', '/me'); set({ ...me, ready: true }); connect() } catch { set({ link: 'lost' }); setTimeout(begin, 1500) }
}
