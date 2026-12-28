import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { nextBid } from '../src/engine/rules.ts'
import { lotKey } from '../src/engine/reducer.ts'
import type { AuctionEvent, User } from '../src/engine/types.ts'
import { createApp } from './app.ts'

const dir = mkdtempSync(join(tmpdir(), 'bid-')), dataFile = join(dir, 'auction.db')
let app: ReturnType<typeof createApp>, base = ''
const people: Record<string, { id: string; cookie: string }> = {}
const boot = async () => { app = createApp({ dataFile, dist: 'src' }); await new Promise<void>((ok) => app.http.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}` }
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

async function call(method: string, path: string, body?: unknown, cookie = '', origin = base) {
  const res = await fetch(base + '/api' + path, { method, headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookie }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '', header: res.headers.get('set-cookie') ?? '', body: await res.json() as Record<string, any> }
}
class Seat {
  ws: WebSocket; event = {} as AuctionEvent; me: User | null = null; meta: any = null; refused: string[] = []; bytes: number[] = []; code = 0; onEvent?: () => void
  constructor(cookie = '', origin = base) {
    this.ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { Origin: origin, Cookie: cookie } })
    this.ws.on('message', (d) => {
      const m = JSON.parse(d.toString())
      if (m.t === 'ev') { this.bytes.push(d.toString().length); this.event = { ...(m.full ? {} : this.event), ...m.patch }; for (const k of m.drop) delete (this.event as any)[k]; this.onEvent?.() }
      if (m.t === 'me') this.me = m.user
      if (m.t === 'meta') this.meta = m
      if (m.t === 'no') this.refused.push(m.why)
    })
    this.ws.on('error', () => {}); this.ws.on('close', (c) => { this.code = c })
  }
  async open() { for (let i = 0; i < 100 && !this.event.id; i++) await wait(10); return this }
  cmd(c: unknown) { this.ws.send(JSON.stringify({ t: 'cmd', c })) }
  async try(c: unknown) { const n = this.refused.length; this.cmd(c); await wait(60); return this.refused.slice(n).join() }
}
const seats: Seat[] = []
const sit = async (who?: string) => { const s = await new Seat(who ? people[who].cookie : '').open(); seats.push(s); return s }
async function invite(key: string, input: object) {
  const made = await call('POST', '/users', input, people.admin.cookie)
  assert.equal(made.status, 200, JSON.stringify(made.body))
  const joined = await call('POST', '/join', { token: made.body.token, password: `${key}-test-password` })
  assert.equal(joined.status, 200)
  people[key] = { id: made.body.user.id, cookie: joined.cookie }
  return made.body.token as string
}
const quiet = (s: Seat) => s.try({ type: 'set', patch: { simulate: false, autoNext: false } })

before(boot)
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }) })

test('first admin needs the setup code, once', async () => {
  const admin = { name: 'Admin', email: 'Admin@Example.com', password: 'admin-test-password' }
  assert.equal((await call('POST', '/setup', { ...admin, code: 'WRONG' })).status, 403)
  assert.equal((await call('POST', '/setup', { ...admin, code: app.setupCode, password: 'short' })).status, 400)
  const ok = await call('POST', '/setup', { ...admin, code: app.setupCode })
  assert.equal(ok.status, 200)
  assert.match(ok.header, /HttpOnly; SameSite=Strict/)
  assert.ok(!JSON.stringify(ok.body).includes('password'))
  people.admin = { id: ok.body.user.id, cookie: ok.cookie }
  assert.equal((await call('POST', '/setup', { ...admin, email: 'b@example.com', code: app.setupCode })).status, 403)
  assert.equal((await call('POST', '/login', { email: 'admin@example.com', password: admin.password })).status, 200)
})
test('invite links work once and accounts cannot be guessed at', async () => {
  const used = await invite('caller', { name: 'Caller', email: 'caller@example.com', role: 'Auctioneer' })
  assert.equal((await call('POST', '/join', { token: used, password: 'another-password' })).status, 404)
  await invite('fal', { name: 'Fal', email: 'fal@example.com', role: 'Team', team: 'MUM', canBid: true })
  await invite('har', { name: 'Har', email: 'har@example.com', role: 'Team', team: 'HYD', canBid: true })
  await invite('cfo', { name: 'Cfo', email: 'cfo@example.com', role: 'Team', team: 'MUM', canBid: false })
  assert.equal((await call('POST', '/users', { name: 'X', email: 'FAL@example.com', role: 'Admin' }, people.admin.cookie)).status, 409)
  const codes: number[] = []
  for (let i = 0; i < 10; i++) codes.push((await call('POST', '/login', { email: 'fal@example.com', password: 'nope' })).status)
  assert.deepEqual([codes[0], codes[9]], [401, 429])
})
test('only admins reach accounts, and other sites are refused', async () => {
  for (const who of ['caller', 'fal']) assert.equal((await call('POST', '/users', { name: 'X', email: 'x@example.com', role: 'Admin' }, people[who].cookie)).status, 403)
  assert.equal((await call('POST', '/users', {})).status, 401)
  assert.equal((await call('POST', '/logout', {}, people.admin.cookie, 'http://evil.example')).status, 403)
  assert.equal((await call('PUT', '/users/' + people.admin.id, { name: 'A', email: 'admin@example.com', role: 'Team', team: 'MUM' }, people.admin.cookie)).status, 409)
  assert.equal((await call('DELETE', '/users/' + people.admin.id, {}, people.admin.cookie)).status, 409)
  const evil = new Seat(people.admin.cookie, 'http://evil.example'); await wait(100)
  assert.equal(evil.event.id, undefined)
})
test('files outside the site cannot be read', async () => {
  for (const path of ['/..%2f..%2fpackage.json', '/%2e%2e/package.json', '/..%5cpackage.json', '/../data/auction.db']) {
    const status = await new Promise<number>((ok) => request(base + '/', { path }, (r) => { r.resume(); ok(r.statusCode!) }).end())
    assert.equal(status, 404, path)
  }
})
test('each role can do its own job and nothing more', async () => {
  const [admin, caller, fal, cfo, anyone] = [await sit('admin'), await sit('caller'), await sit('fal'), await sit('cfo'), await sit()]
  assert.equal(admin.event.status, 'paused')
  assert.equal(await quiet(admin), '')
  const no = 'Not allowed for your role'
  for (const c of [{ type: 'pause' }, { type: 'bid', team: 'MUM', amount: 5 }, { type: 'set', patch: { fast: true } }]) assert.equal(await anyone.try(c), 'Sign in to do that')
  for (const c of [{ type: 'hammer', seen: 'x' }, { type: 'resume' }, { type: 'bid', team: 'HYD', amount: 5 }, { type: 'timeout', team: 'HYD' }, { type: 'team', id: 'MUM', patch: { owner: 'x' } }, { type: 'shortlist', team: 'HYD', player: 'p1' }]) assert.equal(await fal.try(c), no)
  for (const c of [{ type: 'rules', patch: { purse: 500 } }, { type: 'set', patch: { simulate: true } }, { type: 'removePlayer', id: 'p1' }, { type: 'team', id: 'MUM', patch: { pitch: [5, 5, 5, 5] } }, { type: 'newEvent', name: 'x', date: '2026-01-01', skin: 'cricket', simulate: false }]) assert.equal(await caller.try(c), no)
  assert.equal(await cfo.try({ type: 'bid', team: 'MUM', amount: 5 }), 'Only the bidder can do that')
  for (const c of [{ type: 'tick' }, { type: 'online', teams: [] }, { type: 'createEvent', event: {} }, null, [], { type: '__proto__' }, { type: 'set', patch: { status: 'complete' } }, { type: 'rules', patch: { constructor: 1 } }]) assert.equal(await admin.try(c), 'Bad request')
  assert.equal(await admin.try({ type: 'rules', patch: { purse: 500 } }), 'Locked once the auction starts')
  assert.equal(await admin.try({ type: 'rules', patch: { resetSecs: 30, openSecs: 30 } }), '')
  assert.equal(await caller.try({ type: 'resume' }), '')
  assert.equal(anyone.event.status, 'live')
})
test('teams and the public cannot see private information', async () => {
  const [admin, fal, har, anyone] = [await sit('admin'), await sit('fal'), await sit('har'), await sit()]
  const pick = fal.event.queue[3]
  await fal.try({ type: 'shortlist', team: 'MUM', player: pick })
  const list = (s: Seat) => s.event.teams.find((t) => t.id === 'MUM')!.shortlist
  assert.deepEqual([list(fal), list(har), list(anyone), list(admin)], [[pick], [], [], [pick]])
  assert.equal(anyone.event.log.length, 0)
  assert.ok(admin.meta.users.length >= 5 && !JSON.stringify(admin.meta).includes('"password"'))
  assert.equal(fal.meta, null); assert.equal(anyone.meta, null)
})
test('two bids at the same moment: one wins, both teams agree', async () => {
  const [admin, caller, fal, har] = [await sit('admin'), await sit('caller'), await sit('fal'), await sit('har')]
  if (caller.event.lot!.phase === 'sold' || caller.event.lot!.phase === 'unsold') await caller.try({ type: 'next' })
  const amount = nextBid(fal.event)
  fal.bytes = []
  fal.cmd({ type: 'bid', team: 'MUM', amount }); har.cmd({ type: 'bid', team: 'HYD', amount })
  await wait(120)
  const bids = admin.event.lot!.bids
  assert.equal(bids.filter((b) => b.amount === amount).length, 1)
  assert.equal(fal.refused.length + har.refused.length, 1)
  assert.deepEqual(fal.event.lot, har.event.lot)
  assert.ok(Math.max(...fal.bytes) < 4000, `bid update was ${Math.max(...fal.bytes)} bytes`)
  assert.notEqual(await fal.try({ type: 'bid', team: 'MUM', amount: nextBid(fal.event) + 0.07 }), '')
  // A late click on an old screen must not sell to the wrong team.
  const seen = lotKey(caller.event), leader = bids.at(-1)!.team, rival = leader === 'MUM' ? har : fal
  assert.equal(await rival.try({ type: 'bid', team: rival.me!.team, amount: nextBid(rival.event) }), '')
  assert.match(await caller.try({ type: 'hammer', seen }), /just changed/)
  assert.equal(await caller.try({ type: 'hammer', seen: lotKey(caller.event) }), '')
  assert.equal(caller.event.lot!.phase, 'sold')
  assert.equal(caller.event.players.find((p) => p.id === caller.event.lot!.playerId)!.soldTo, rival.me!.team)
})
test('an edit that would leave a team unable to finish is refused', async () => {
  const admin = await sit('admin')
  const keepers = admin.event.players.filter((p) => p.role === 'WK' && p.status !== 'sold')
  for (const k of keepers) admin.cmd({ type: 'removePlayer', id: k.id })
  // Each edit may need the solver, which takes a while on a small server.
  for (let i = 0; i < 100 && !admin.refused.length; i++) await wait(100)
  await wait(500)
  assert.match(admin.refused.at(-1)!, /could not finish/)
  assert.ok(admin.event.players.some((p) => p.role === 'WK' && p.status !== 'sold'))
  assert.equal(await admin.try({ type: 'savePlayer', player: { id: '', name: 'New Player', role: 'WK', tier: 'D', points: 40, status: 'sold', soldTo: 'MUM' } }), '')
  assert.equal(admin.event.players.find((p) => p.name === 'New Player')!.status, 'pool')
})
test('suspending someone ends their session at once', async () => {
  const har = await sit('har')
  const put = await call('PUT', '/users/' + people.har.id, { name: 'Har', email: 'har@example.com', role: 'Team', team: 'HYD', canBid: true, active: false }, people.admin.cookie)
  assert.equal(put.status, 200); await wait(80)
  assert.equal(har.code, 4401)
  assert.equal((await call('GET', '/me', undefined, people.har.cookie)).body.user, null)
  assert.equal((await call('POST', '/login', { email: 'har@example.com', password: 'har-test-password' })).status, 401)
})
test('practice runs on a copy and leaves the real event as it was', async () => {
  const admin = await sit('admin'), caller = await sit('caller'), real = admin.event
  assert.equal(await caller.try({ type: 'startPractice' }), 'Not allowed for your role')
  assert.match(await admin.try({ type: 'endPractice' }), /No practice/)
  if (real.status === 'live') { assert.match(await admin.try({ type: 'startPractice' }), /running/); await admin.try({ type: 'pause' }) }
  const kept = JSON.stringify(app.event())
  assert.equal(await admin.try({ type: 'startPractice' }), '')
  const first = admin.event.id
  assert.equal(admin.event.practice, real.id); assert.equal(caller.event.id, first)
  assert.ok(admin.event.players.every((p) => p.status === 'pool' && p.soldTo === undefined))
  await admin.try({ type: 'start' }); await admin.try({ type: 'bid', team: 'MUM', amount: nextBid(admin.event) })
  assert.equal(admin.event.lot!.bids.length, 1)
  await admin.try({ type: 'startPractice' })
  assert.notEqual(admin.event.id, first); assert.equal(admin.event.practice, real.id); assert.equal(admin.event.status, 'setup')
  await admin.try({ type: 'endPractice' })
  assert.equal(JSON.stringify(app.event()), kept)
  assert.ok(!admin.meta.events.some((e: { id: string; name: string }) => e.name === 'Practice'))
  assert.ok(!Object.values(app.store.loadEvents()!.events).some((e) => e.practice))
})
test('a restart keeps everything and waits for the operator', async () => {
  const before = app.event(), sold = before.players.filter((p) => p.status === 'sold').length
  await app.close(); await boot()
  assert.equal(app.event().players.filter((p) => p.status === 'sold').length, sold)
  assert.equal(app.event().status, 'paused')
  assert.equal((await sit('admin')).me!.role, 'Admin')
})
test('120 connections stay in step under fast bidding', async () => {
  const admin = await sit('admin')
  await admin.try({ type: 'resume' })
  if (!['open', 'bidding'].includes(admin.event.lot!.phase)) await admin.try({ type: 'next' })
  const room = await Promise.all(Array.from({ length: 120 }, () => new Seat().open()))
  const delays: number[] = []
  let teams = admin.event.teams.map((t) => t.id)
  for (let i = 0; i < 25; i++) {
    const lead = admin.event.lot!.bids.at(-1)?.team, amount = nextBid(admin.event)
    teams = teams.filter((t) => { const l = admin.event.lot!.limits[t]; return !l.block && l.max >= amount })
    const team = teams.find((t) => t !== lead)
    if (!team) break
    const started = performance.now(), count = admin.event.lot!.bids.length + 1
    const all = Promise.all(room.map((s) => new Promise<void>((ok) => { s.onEvent = () => { if ((s.event.lot?.bids.length ?? 0) >= count) ok() } })))
    admin.cmd({ type: 'bid', team, amount }); await all
    delays.push(performance.now() - started)
  }
  delays.sort((a, b) => a - b)
  console.log(`bid to all 120 screens: median ${delays[delays.length >> 1].toFixed(0)} ms, worst ${delays.at(-1)!.toFixed(0)} ms, ${delays.length} bids`)
  assert.ok(delays.length > 5 && delays.at(-1)! < 500)
  room.forEach((s) => assert.deepEqual(s.event.lot, admin.event.lot))
  room.forEach((s) => s.ws.terminate())
})
