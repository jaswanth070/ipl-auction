import { randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import type { AuctionEvent, Db, EventSummary, User } from '../src/engine/types.ts'
import { bidBlock, cr, nextBid, playerOf, type Reserve } from '../src/engine/rules.ts'
import { LIVE_RULES, biddingOpen, botBid, botNominate, limitsFor, reduce, reduceEvent } from '../src/engine/reducer.ts'
import { fastForward, makeEvent, practiceOf } from '../src/engine/seed.ts'
import { Refused, authorise, parse, text, viewer, type Request } from './access.ts'
import { canAllFinish, fullReserve } from './safe.ts'
import { Store, type UserInput } from './store.ts'

export interface Options { dataFile: string; dist?: string; trustProxy?: boolean; seedDemo?: boolean }
interface Client { ws: WebSocket; user: User | null; token?: string; sent: Record<string, unknown> | null; alive: boolean; allowance: number }

const MAX_CLIENTS = 500
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }

/** Remembers answers for the current squads, so the next player's limits can be worked out between lots. */
function remembering(reserve: Reserve): Reserve {
  let players: unknown, rules: unknown, known = new Map<string, ReturnType<Reserve>>()
  return (ev, team, player) => {
    if (ev.players !== players || ev.rules !== rules) { players = ev.players; rules = ev.rules; known = new Map() }
    const key = `${ev.id}:${team}:${player.id}`
    if (!known.has(key)) known.set(key, reserve(ev, team, player))
    return known.get(key)!
  }
}

class Throttle {
  private hits = new Map<string, { n: number; until: number }>()
  take(key: string, limit: number) {
    const now = Date.now(), h = this.hits.get(key)
    if (!h || h.until < now) { this.hits.set(key, { n: 1, until: now + 300000 }); return }
    if (h.n >= limit) throw new HttpError(429, 'Too many attempts. Try again in a few minutes')
    h.n++
  }
  clear(key: string) { this.hits.delete(key) }
  sweep() { const now = Date.now(); for (const [k, h] of this.hits) if (h.until < now) this.hits.delete(k) }
}
class HttpError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status } }

export function createApp(options: Options) {
  const store = new Store(options.dataFile), reserve = remembering(fullReserve), view = viewer(), throttle = new Throttle()
  const clients = new Set<Client>()
  const setupCode = randomBytes(5).toString('hex').toUpperCase()

  /* ---------- State ---------- */
  function firstEvents(): Db {
    let demo = makeEvent('demo', 'Leadership Offsite 2026', new Date().toISOString().slice(0, 10), 'cricket', true)
    if (options.seedDemo !== false) demo = fastForward(demo, 58, Date.now(), 11, reserve)
    return { activeId: demo.id, events: { [demo.id]: demo } }
  }
  /** Nothing moves after a restart until an operator resumes. */
  function settle(ev: AuctionEvent): AuctionEvent {
    const still = { ...ev, online: [] }
    return ev.status === 'live' || ev.status === 'timeout' ? { ...still, status: 'paused', timeoutTeam: undefined, timeoutEnds: undefined, heldMs: ev.lot?.window ?? 0 } : still
  }
  const loaded = store.loadEvents() ?? firstEvents()
  let db: Db = { ...loaded, events: Object.fromEntries(Object.entries(loaded.events).map(([k, e]) => [k, settle(e)])) }
  store.saveEvents(db)
  const active = () => db.events[db.activeId]

  let lastMeta = ''
  const summaries = (): EventSummary[] => Object.values(db.events).map((e) => ({ id: e.id, name: e.name, date: e.date, skin: e.skin, status: e.status, teams: e.teams.length, sold: e.players.filter((p) => p.status === 'sold').length }))
  const metaText = () => JSON.stringify({ t: 'meta', events: summaries(), users: store.users(), lan: lanAddresses() })
  function pushMeta() {
    const next = metaText()
    if (next === lastMeta) return
    lastMeta = next
    for (const c of clients) if (c.user?.role === 'Admin') c.ws.send(next)
  }

  function commit(next: Db) {
    if (next === db) return
    store.saveEvents(next, db)
    db = next
    for (const c of clients) push(c)
    pushMeta()
    prepareNext()
  }
  function push(c: Client) {
    // A client this far behind is better off reconnecting for a fresh copy.
    if (c.ws.bufferedAmount > 4_000_000) return c.ws.terminate()
    const now = view(active(), c.user) as unknown as Record<string, unknown>, before = c.sent
    const full = !before || before.id !== now.id
    const patch: Record<string, unknown> = {}, drop: string[] = []
    for (const k in now) if (now[k] === undefined) { if (!full && before![k] !== undefined) drop.push(k) } else if (full || before![k] !== now[k]) patch[k] = now[k]
    c.sent = now
    if (full || drop.length || Object.keys(patch).length) c.ws.send(JSON.stringify({ t: 'ev', full, patch, drop, now: Date.now() }))
  }
  /** Work out the next player's limits a team at a time while the current result is on screen. */
  function prepareNext() {
    const ev = active(), id = ev.queue[0]
    if (!id || ev.status === 'setup' || biddingOpen(ev)) return
    const player = playerOf(ev, id), teams = ev.teams.map((t) => t.id)
    const step = () => {
      const team = teams.pop(), cur = active()
      if (!team || cur.players !== ev.players || cur.queue[0] !== id || biddingOpen(cur)) return
      limitsFor({ ...cur, teams: cur.teams.filter((t) => t.id === team) }, player, (_, t, p) => reserve(cur, t, p))
      setImmediate(step)
    }
    setImmediate(step)
  }

  /* ---------- Commands ---------- */
  function run(user: User | null, input: unknown) {
    const now = Date.now(), ev = active(), c: Request = parse(input, ev)
    authorise(user, c)
    const replace = (next: AuctionEvent) => commit({ ...db, events: { ...db.events, [ev.id]: next } })
    switch (c.type) {
      case 'newEvent': {
        const event = makeEvent(randomUUID(), c.name, c.date, c.skin, c.simulate)
        commit(reduce(reduce(db, { type: 'pause' }, now, reserve), { type: 'createEvent', event }, now, reserve))
        return syncOnline()
      }
      case 'openEvent': {
        if (!db.events[c.id]) throw new Refused('Unknown event')
        commit(reduce(reduce(db, { type: 'pause' }, now, reserve), c, now, reserve))
        return syncOnline()
      }
      case 'startPractice': case 'endPractice': {
        const home = db.events[ev.practice ?? ev.id]
        if (!home) throw new Refused('Open your event first')
        if (c.type === 'endPractice' && !ev.practice) throw new Refused('No practice is open')
        if (!ev.practice && !['setup', 'paused', 'complete'].includes(ev.status)) throw new Refused('Your auction is running. Pause it first')
        // Only practice copies are ever deleted here.
        const events = Object.fromEntries(Object.entries(db.events).filter(([, e]) => !e.practice))
        const copy = c.type === 'startPractice' ? practiceOf(home, randomUUID()) : home
        commit({ activeId: copy.id, events: { ...events, [copy.id]: copy } })
        return syncOnline()
      }
      case 'start':
        if (ev.status !== 'setup') throw new Refused('Already started')
        if (!canAllFinish(ev)) throw new Refused('The player pool cannot fill every squad under these rules')
        break
      case 'rules':
        if (ev.status !== 'setup' && Object.keys(c.patch).some((k) => !LIVE_RULES.includes(k as never))) throw new Refused('Locked once the auction starts')
        break
      case 'savePlayer': case 'removePlayer': {
        const id = c.type === 'savePlayer' ? c.player.id : c.id, old = ev.players.find((p) => p.id === id)
        if (old?.status === 'sold' || (old && ev.lot?.playerId === old.id)) throw new Refused('That player is locked')
        if (ev.status === 'complete') throw new Refused('The auction is complete')
        const next = reduceEvent(ev, c.type === 'savePlayer' && !c.player.id ? { ...c, player: { ...c.player, id: randomUUID() } } : c, now, reserve)
        if (ev.status === 'setup') return replace(next)
        const unsafe = () => { throw new Refused('Some teams could not finish their squads after that') }
        if (!biddingOpen(next)) { if (!canAllFinish(next)) unsafe(); return replace(next) }
        const lot = next.lot!, limits = limitsFor(next, playerOf(next, lot.playerId), reserve), top = lot.bids.at(-1)
        if (top ? limits[top.team].block || top.amount > limits[top.team].max : !canAllFinish(next)) unsafe()
        return replace({ ...next, lot: { ...lot, limits } })
      }
    }
    const next = reduceEvent(ev, c, now, reserve)
    if (next === ev) {
      if (c.type === 'bid') {
        const lot = ev.lot
        if (lot && biddingOpen(ev) && ev.status === 'live' && now <= lot.deadline && c.amount < nextBid(ev)) throw new Refused(lot.bids.at(-1)?.team === c.team ? 'You already lead' : 'Another bid came first')
        throw new Refused(bidBlock(ev, c.team) === 'Leading' ? 'You already lead' : 'Bidding has closed')
      }
      if (c.type === 'hammer' || c.type === 'undo') throw new Refused('That just changed. Check and try again')
      if (c.type === 'timeout') throw new Refused('No time-out available')
      if (c.type === 'nominate') throw new Refused('Cannot nominate that player')
      return
    }
    replace(next)
    if (c.type === 'bid' && next.log[0] !== ev.log[0] && next.log[0].kind === 'blocked') throw new Refused(`${cr(c.amount)} Cr is not allowed: ${next.log[0].text.split(': ')[1]}`)
  }

  function syncOnline() {
    const present = new Set([...clients].filter((c) => c.user?.role === 'Team' && c.user.canBid).map((c) => c.user!.team))
    const ev = active(), teams = ev.teams.map((t) => t.id).filter((t) => present.has(t))
    if (teams.join() !== ev.online.join()) commit({ ...db, events: { ...db.events, [ev.id]: { ...ev, online: teams } } })
  }

  /* ---------- Clock ---------- */
  let botAt = 0
  const clock = setInterval(() => {
    try {
      const now = Date.now()
      let next = reduce(db, { type: 'tick' }, now, reserve)
      const ev = next.events[next.activeId]
      if (ev.simulate && now > botAt) {
        botAt = now + 1100 + Math.random() * 2300
        const manned = (t: string) => ev.online.includes(t)
        const c = ev.status === 'nominating' ? botNominate(ev, manned) : botBid(ev, Math.random, manned)
        if (c) next = reduce(next, c, now, reserve)
      }
      commit(next)
    } catch (e) { console.error('Clock:', e) }
  }, 100)
  const heartbeat = setInterval(() => {
    throttle.sweep()
    for (const c of clients) {
      if (!c.alive) { c.ws.terminate(); continue }
      if (c.token && !store.session(c.token)) { c.ws.close(4401, 'Signed out'); continue }
      c.alive = false; c.ws.ping()
    }
  }, 8000)

  /* ---------- HTTP ---------- */
  const cookieOf = (req: IncomingMessage) => /(?:^|;\s*)bb_session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
  const secure = (req: IncomingMessage) => !!options.trustProxy && String(req.headers['x-forwarded-proto']).split(',')[0].trim() === 'https'
  const ipOf = (req: IncomingMessage) => (options.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim()) || req.socket.remoteAddress || ''
  const sameSite = (req: IncomingMessage) => { const o = req.headers.origin; if (!o) return false; try { return new URL(o).host === req.headers.host } catch { return false } }
  const setCookie = (req: IncomingMessage, res: ServerResponse, value: string, maxAge: number) =>
    res.setHeader('Set-Cookie', `bb_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`)

  async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
    if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'Bad request')
    const parts: Buffer[] = []; let size = 0
    for await (const part of req) { size += part.length; if (size > 16384) throw new HttpError(413, 'Too large'); parts.push(part) }
    try { const v = JSON.parse(Buffer.concat(parts).toString()); if (v && typeof v === 'object' && !Array.isArray(v)) return v } catch { /* below */ }
    throw new HttpError(400, 'Bad request')
  }
  const password = (v: unknown) => { if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw new HttpError(400, 'Use at least 10 characters'); return v }
  const email = (v: unknown) => { const e = text(v, 120, 'Email').toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, 'Email is not valid'); return e }
  function userInput(b: Record<string, unknown>, id?: string): UserInput {
    const role = b.role === 'Admin' || b.role === 'Auctioneer' || b.role === 'Team' ? b.role : (() => { throw new HttpError(400, 'Choose a role') })()
    const mail = email(b.email)
    if (store.emailTaken(mail, id)) throw new HttpError(409, 'That email is already in use')
    if (role === 'Team' && !active().teams.some((t) => t.id === b.team)) throw new HttpError(400, 'Choose a team')
    return { name: text(b.name, 40, 'Name'), email: mail, role, team: role === 'Team' ? String(b.team) : undefined, canBid: role === 'Team' && b.canBid === true }
  }
  /** Bring open connections in line with an account that has changed. */
  function refresh(id: string) {
    const user = store.user(id)
    for (const c of clients) {
      if (c.user?.id !== id) continue
      if (!user?.active || !store.session(c.token)) { c.ws.close(4401, 'Signed out'); clients.delete(c); continue }
      c.user = user; c.sent = null
      c.ws.send(JSON.stringify({ t: 'me', user })); push(c)
      if (user.role === 'Admin') c.ws.send(metaText())
    }
    syncOnline(); pushMeta()
  }

  let settingUp = false
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<unknown> {
    const token = cookieOf(req), me = store.session(token), ip = ipOf(req)
    if (req.method === 'GET' && path === '/api/health') return { ok: true, live: Object.values(db.events).some((e) => e.status === 'live' || e.status === 'timeout') }
    if (req.method === 'GET' && path === '/api/me') return { user: me, setup: !store.hasAdmin() }
    if (!sameSite(req)) throw new HttpError(403, 'Not allowed')
    const signedIn = (user: User) => { const s = store.startSession(user.id); setCookie(req, res, s.token, s.maxAge); return { user: store.user(user.id) } }

    if (req.method === 'POST' && path === '/api/setup') {
      const b = await body(req)
      throttle.take('setup:' + ip, 10)
      if (store.hasAdmin() || settingUp) throw new HttpError(403, 'Setup is already done')
      if (String(b.code ?? '').trim().toUpperCase() !== setupCode) throw new HttpError(403, 'That setup code is not right')
      const name = text(b.name, 40, 'Name'), mail = email(b.email), pass = password(b.password)
      settingUp = true
      try {
        const old = store.users().find((u) => u.email.toLowerCase() === mail)
        const user = old ?? store.addUser({ name, email: mail, role: 'Admin' })
        if (old) store.updateUser(old.id, { name, email: mail, role: 'Admin', active: true })
        await store.setPassword(user.id, pass)
        pushMeta()
        return signedIn(user)
      } finally { settingUp = false }
    }
    if (req.method === 'POST' && path === '/api/login') {
      const b = await body(req), mail = String(b.email ?? '').trim().toLowerCase().slice(0, 120), key = `login:${ip}:${mail}`
      throttle.take('login:' + ip, 120); throttle.take(key, 8)
      const user = await store.signIn(mail, String(b.password ?? '').slice(0, 200))
      if (!user) throw new HttpError(401, 'Email or password is not right')
      throttle.clear(key)
      return signedIn(user)
    }
    if (req.method === 'POST' && path === '/api/logout') {
      if (token) { store.endSession(token); for (const c of clients) if (c.token === token) c.ws.close(4401, 'Signed out') }
      setCookie(req, res, '', 0)
      return {}
    }
    if (req.method === 'POST' && (path === '/api/invite' || path === '/api/join')) {
      const b = await body(req), invite = String(b.token ?? '')
      throttle.take('invite:' + ip, 200)
      const user = store.invited(invite)
      if (!user) throw new HttpError(404, 'This link has expired or was already used')
      if (path === '/api/invite') return { name: user.name, email: user.email }
      const pass = password(b.password)
      if (!store.useInvite(invite)) throw new HttpError(404, 'This link has expired or was already used')
      await store.setPassword(user.id, pass)
      store.endSessions(user.id); refresh(user.id)
      return signedIn(user)
    }

    const match = /^\/api\/users(?:\/([\w-]{1,60})(\/invite)?)?$/.exec(path)
    if (match) {
      if (me?.role !== 'Admin') throw new HttpError(me ? 403 : 401, 'Admins only')
      const [, id, inviting] = match, target = id ? store.user(id) : undefined
      if (id && !target) throw new HttpError(404, 'That user no longer exists')
      if (req.method === 'POST' && !id) { const user = store.addUser(userInput(await body(req))); pushMeta(); return { user, token: store.invite(user.id) } }
      if (req.method === 'POST' && inviting) {
        if (!target!.active) throw new HttpError(409, 'Turn their access back on first')
        return { user: target, token: store.invite(id) }
      }
      if (req.method === 'PUT' && !inviting) {
        const b = await body(req), next = { ...userInput(b, id), active: b.active !== false }
        if (store.isLastAdmin(id) && (next.role !== 'Admin' || !next.active)) throw new HttpError(409, 'Keep at least one admin')
        store.updateUser(id, next); refresh(id)
        return { user: store.user(id) }
      }
      if (req.method === 'DELETE' && !inviting) {
        if (store.isLastAdmin(id)) throw new HttpError(409, 'Keep at least one admin')
        store.removeUser(id); refresh(id)
        return {}
      }
    }
    throw new HttpError(404, 'Not found')
  }

  function file(res: ServerResponse, path: string) {
    if (!options.dist) { res.writeHead(404).end(); return }
    const root = resolve(options.dist)
    let target = resolve(join(root, path))
    const isFile = (p: string) => { try { return statSync(p).isFile() } catch { return false } }
    if (!target.startsWith(root + sep) || !isFile(target)) {
      if (extname(path)) { res.writeHead(404).end(); return }
      target = join(root, 'index.html')
      if (!isFile(target)) { res.writeHead(503, { 'Content-Type': 'text/plain' }).end('Run "npm run build" first'); return }
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream', 'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
    createReadStream(target).on('error', () => res.destroy()).pipe(res)
  }

  const http = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'SAMEORIGIN'); res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'")
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
      if (!path.startsWith('/api/')) return req.method === 'GET' || req.method === 'HEAD' ? file(res, path) : void res.writeHead(405).end()
      const out = JSON.stringify(await api(req, res, path))
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(out)
    } catch (e) {
      const status = e instanceof HttpError ? e.status : e instanceof Refused ? 400 : e instanceof URIError || e instanceof TypeError && (e as { code?: string }).code === 'ERR_INVALID_URL' ? 400 : 500
      if (status === 500) console.error(e)
      if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong' : status === 400 && !(e instanceof HttpError || e instanceof Refused) ? 'Bad request' : (e as Error).message }))
    }
  })

  /* ---------- Live connections ---------- */
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16384 })
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    const path = (req.url ?? '').split('?')[0]
    if (path !== '/ws' || !sameSite(req) || clients.size >= MAX_CLIENTS) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const token = cookieOf(req), user = store.session(token)
      const c: Client = { ws, user, token: user ? token : undefined, sent: null, alive: true, allowance: 40 }
      clients.add(c)
      ws.on('pong', () => { c.alive = true; c.allowance = 40 })
      ws.on('error', () => ws.terminate())
      ws.on('close', () => { clients.delete(c); if (!closed) syncOnline() })
      ws.on('message', (raw) => {
        let id: unknown
        try {
          const m = JSON.parse(raw.toString())
          if (m?.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', sent: m.sent, now: Date.now() })); return }
          if (m?.t !== 'cmd' || !clients.has(c)) return
          id = m.id
          if (--c.allowance < 0) throw new Refused('Too many requests. Wait a moment')
          run(c.user, m.c)
        } catch (e) {
          const known = e instanceof Refused
          if (!known && !(e instanceof SyntaxError)) console.error(e)
          ws.send(JSON.stringify({ t: 'no', id, why: known ? e.message : 'Something went wrong' }))
        }
      })
      ws.send(JSON.stringify({ t: 'me', user })); push(c)
      if (user?.role === 'Admin') ws.send(metaText())
      syncOnline()
    })
  })

  let closed = false
  return {
    http, store, setupCode, event: active,
    close: () => new Promise<void>((done) => {
      closed = true
      clearInterval(clock); clearInterval(heartbeat)
      for (const c of clients) c.ws.terminate()
      http.close(() => { store.close(); done() }); http.closeAllConnections()
    }),
  }
}

export const lanAddresses = () => Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => a.address)
