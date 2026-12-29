import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { categoryOf, nextBid } from '../src/engine/rules.ts'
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
  ws: WebSocket; event = {} as AuctionEvent; me: User | null = null; meta: any = null; refused: string[] = []; raw: string[] = []; code = 0; onEvent?: () => void
  constructor(cookie = '', origin = base) {
    this.ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { Origin: origin, Cookie: cookie } })
    this.ws.on('message', (d) => {
      this.raw.push(d.toString())
      const m = JSON.parse(d.toString())
      if (m.t === 'ev') { this.event = { ...(m.full ? {} : this.event), ...m.patch }; for (const k of m.drop) delete (this.event as any)[k]; this.onEvent?.() }
      if (m.t === 'me') this.me = m.user
      if (m.t === 'meta') this.meta = m
      if (m.t === 'no') this.refused.push(m.why)
    })
    this.ws.on('error', () => {}); this.ws.on('close', (c) => { this.code = c })
  }
  async open() { for (let i = 0; i < 100 && !this.event.id; i++) await wait(10); return this }
  cmd(c: unknown) { this.ws.send(JSON.stringify({ t: 'cmd', c })) }
  /** The request after the command cannot be answered until a busy server has dealt with the command. */
  async try(c: unknown) { const n = this.refused.length; this.cmd(c); await wait(20); await call('GET', '/me'); await wait(60); return this.refused.slice(n).join() }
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
  await invite('desk', { name: 'Desk', email: 'desk@example.com', role: 'Operator' })
  await invite('fal', { name: 'Fal', email: 'fal@example.com', role: 'Team', team: 'MUM', canBid: true })
  await invite('har', { name: 'Har', email: 'har@example.com', role: 'Team', team: 'HYD', canBid: true })
  await invite('cfo', { name: 'Cfo', email: 'cfo@example.com', role: 'Team', team: 'MUM', canBid: false })
  assert.equal((await call('POST', '/users', { name: 'X', email: 'FAL@example.com', role: 'Admin' }, people.admin.cookie)).status, 409)
  const codes: number[] = []
  for (let i = 0; i < 10; i++) codes.push((await call('POST', '/login', { email: 'fal@example.com', password: 'nope' })).status)
  assert.deepEqual([codes[0], codes[9]], [401, 429])
})
test('only admins reach accounts, and other sites are refused', async () => {
  for (const who of ['caller', 'desk', 'fal']) assert.equal((await call('POST', '/users', { name: 'X', email: 'x@example.com', role: 'Admin' }, people[who].cookie)).status, 403)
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
test('there can be at most two console operators', async () => {
  const make = (n: number) => call('POST', '/users', { name: 'Op', email: `op${n}@example.com`, role: 'Operator' }, people.admin.cookie)
  const second = await make(2)
  assert.equal(second.status, 200)
  assert.match((await make(3)).body.error, /at most 2/)
  const caller = { name: 'Caller', email: 'caller@example.com', active: true }
  assert.equal((await call('PUT', '/users/' + people.caller.id, { ...caller, role: 'Operator' }, people.admin.cookie)).status, 409)
  // Suspending one frees the place, and it cannot be switched back on while the place is taken.
  const two = { name: 'Op', email: 'op2@example.com', role: 'Operator' }
  assert.equal((await call('PUT', '/users/' + second.body.user.id, { ...two, active: false }, people.admin.cookie)).status, 200)
  const third = await make(3)
  assert.equal(third.status, 200)
  assert.equal((await call('PUT', '/users/' + second.body.user.id, { ...two, active: true }, people.admin.cookie)).status, 409)
  for (const u of [second, third]) await call('DELETE', '/users/' + u.body.user.id, {}, people.admin.cookie)
})
test('each role can do its own job and nothing more', async () => {
  const [admin, desk, caller, fal, cfo, anyone] = [await sit('admin'), await sit('desk'), await sit('caller'), await sit('fal'), await sit('cfo'), await sit()]
  const no = 'Not allowed for your role', live = [{ type: 'start' }, { type: 'intro', no: 3, sealed: false }, { type: 'bid', team: 'MUM', amount: 5 }, { type: 'reveal', seen: 'x' }, { type: 'sell', seen: 'x' }, { type: 'pause' }, { type: 'break', team: 'MUM' }, { type: 'set', patch: { screen: 'leaderboard' } }]
  for (const c of live) {
    assert.equal(await anyone.try(c), 'Sign in to do that')
    // The auctioneer only watches, and teams never bid through the site in open bidding.
    assert.equal(await caller.try(c), no); assert.equal(await fal.try(c), no)
  }
  assert.equal(await fal.try({ type: 'offer', team: 'HYD', amount: 5 }), no)
  assert.match(await cfo.try({ type: 'offer', team: 'MUM', amount: 5 }), /Only your team/)
  for (const c of [{ type: 'rules', patch: { purse: 500 } }, { type: 'set', patch: { name: 'x' } }, { type: 'removePlayer', id: 'p1' }, { type: 'team', id: 'MUM', patch: { pitch: [5, 5, 5, 5] } }, { type: 'shuffle' }, { type: 'offer', team: 'MUM', amount: 5 }, { type: 'newEvent', name: 'x', date: '2026-01-01', skin: 'cricket', copy: false }]) assert.equal(await desk.try(c), no)
  for (const c of [{ type: 'tick' }, { type: 'online', teams: [] }, { type: 'createEvent', event: {} }, null, [], { type: '__proto__' }, { type: 'set', patch: { status: 'complete' } }, { type: 'rules', patch: { constructor: 1 } }]) assert.equal(await admin.try(c), 'Bad request')
  assert.match(await admin.try({ type: 'rules', patch: { clock: { MQ: 5 } } }), /Time must be/)
  assert.equal(await admin.try({ type: 'rules', patch: { clock: { MQ: 360, BAT: 300, WK: 300, AR: 300, FST: 240, SPN: 270 } } }), '')
  assert.equal(await desk.try({ type: 'start' }), '')
  assert.equal(anyone.event.status, 'live')
  assert.match(await admin.try({ type: 'rules', patch: { purse: 500 } }), /Locked/)
})
test('nobody but staff can tell which number is which player', async () => {
  const [admin, desk, caller, fal, anyone] = [await sit('admin'), await sit('desk'), await sit('caller'), await sit('fal'), await sit()]
  for (const s of [admin, desk]) assert.ok(s.event.players.every((p) => p.no! > 0))
  for (const s of [caller, fal, anyone]) { assert.ok(s.event.players.every((p) => p.no === undefined)); assert.equal(s.event.numbers!.left.length, 160); assert.ok(!s.raw.join().includes('"no":')) }
  // Teams and the public do not even get the names of players still to come.
  for (const s of [fal, anyone]) { assert.equal(s.event.players.length, 0); for (const p of admin.event.players) assert.ok(!s.raw.join().includes(p.name)) }
  assert.equal(anyone.event.log.length, 0); assert.equal(fal.meta, null); assert.equal(anyone.meta, null)
  assert.ok(!JSON.stringify(admin.meta).includes('"password"'))
})
test('the operator runs a sale and both operators can enter the same bid', async () => {
  const [admin, desk, desk2, caller, anyone] = [await sit('admin'), await sit('desk'), await sit('desk'), await sit('caller'), await sit()]
  const p = admin.event.players.find((x) => categoryOf(x) === 'BAT')!
  assert.equal(await desk.try({ type: 'intro', no: p.no, sealed: false }), '')
  assert.equal(anyone.event.players.find((x) => x.id === p.id)!.no, p.no)
  const amount = nextBid(desk.event)
  desk.cmd({ type: 'bid', team: 'MUM', amount }); desk2.cmd({ type: 'bid', team: 'MUM', amount }); await wait(80)
  assert.deepEqual([desk.refused, desk2.refused, anyone.event.lot!.bids.length], [[], [], 1])
  assert.match(await desk.try({ type: 'bid', team: 'HYD', amount: amount + 0.123 }), /2 decimals/)
  // A late press on an old screen must not sell to the wrong team.
  const seen = lotKey(desk2.event)
  assert.equal(await desk.try({ type: 'bid', team: 'HYD', amount: amount + 1.5 }), '')
  assert.match(await desk2.try({ type: 'sell', seen }), /just changed/)
  assert.equal(await desk2.try({ type: 'sell', seen: lotKey(desk2.event) }), '')
  assert.equal(caller.event.players.find((x) => x.id === p.id)!.soldTo, 'HYD')
})
test('sealed amounts never leave the server before the reveal', async () => {
  const [admin, desk, caller, fal, har, cfo, anyone] = [await sit('admin'), await sit('desk'), await sit('caller'), await sit('fal'), await sit('har'), await sit('cfo'), await sit()]
  const all = [admin, desk, caller, fal, har, cfo, anyone], p = admin.event.players.find((x) => categoryOf(x) === 'SPN' && x.status === 'pool')!
  assert.equal(await desk.try({ type: 'intro', no: p.no, sealed: true }), '')
  for (const s of all) s.raw = []
  // Amounts that cannot turn up by chance in anything else.
  assert.equal(await fal.try({ type: 'offer', team: 'MUM', amount: 17.31 }), '')
  assert.equal(await har.try({ type: 'offer', team: 'HYD', amount: 18.47 }), '')
  assert.equal(await admin.try({ type: 'offer', team: 'LKO', amount: 16.29 }), '')
  const late = [await sit('admin'), await sit('desk'), await sit()]
  for (const s of [admin, desk, caller, anyone, ...late]) {
    assert.deepEqual(s.event.lot!.submitted, ['MUM', 'HYD', 'LKO'])
    assert.doesNotMatch(s.raw.join(), /17\.31|18\.47|16\.29|offers|"mine"/)
  }
  assert.doesNotMatch(har.raw.join(), /17\.31|16\.29|offers/); assert.equal(har.event.lot!.mine, 18.47)
  for (const s of [fal, cfo]) { assert.doesNotMatch(s.raw.join(), /18\.47|16\.29|offers/); assert.equal(s.event.lot!.mine, 17.31) }
  assert.match(await desk.try({ type: 'sell', seen: lotKey(desk.event) }), /Reveal/)
  assert.equal(await desk.try({ type: 'reveal', seen: lotKey(desk.event) }), '')
  for (const s of all) assert.deepEqual(s.event.lot!.results, [{ team: 'HYD', amount: 18.47 }, { team: 'MUM', amount: 17.31 }, { team: 'LKO', amount: 16.29 }])
  assert.match(await fal.try({ type: 'offer', team: 'MUM', amount: 30 }), /closed/)
  assert.equal(await desk.try({ type: 'sell', seen: lotKey(desk.event) }), '')
  assert.equal(anyone.event.players.find((x) => x.id === p.id)!.price, 18.47)
})
test('an edit that would leave a team unable to finish is refused', async () => {
  const admin = await sit('admin')
  for (const k of admin.event.players.filter((p) => p.role === 'WK' && p.status !== 'sold')) admin.cmd({ type: 'removePlayer', id: k.id })
  // Each edit may need the solver, which takes a while on a small server.
  for (let i = 0; i < 100 && !admin.refused.length; i++) await wait(100)
  await wait(500)
  assert.match(admin.refused.at(-1)!, /could not finish/)
  assert.ok(admin.event.players.some((p) => p.role === 'WK' && p.status !== 'sold'))
  assert.equal(await admin.try({ type: 'savePlayer', player: { id: '', name: 'New Player', role: 'WK', tier: 'D', points: 40, status: 'sold', soldTo: 'MUM' } }), '')
  const made = admin.event.players.find((p) => p.name === 'New Player')!
  assert.equal(made.status, 'pool'); assert.equal(admin.event.players.filter((p) => p.no === made.no).length, 1)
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
  await admin.try({ type: 'start' }); await admin.try({ type: 'intro', no: 7, sealed: false }); await admin.try({ type: 'bid', team: 'MUM', amount: nextBid(admin.event) })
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
test('120 connections stay in step', async () => {
  const admin = await sit('admin')
  await admin.try({ type: 'resume' }); await admin.try({ type: 'intro', no: admin.event.players.find((p) => p.status === 'pool')!.no, sealed: false })
  const room = await Promise.all(Array.from({ length: 120 }, () => new Seat().open())), delays: number[] = []
  for (let i = 0; i < 12; i++) {
    const started = performance.now(), count = admin.event.lot!.bids.length + 1
    const all = Promise.all(room.map((s) => new Promise<void>((ok) => { s.onEvent = () => { if ((s.event.lot?.bids.length ?? 0) >= count) ok() } })))
    admin.cmd({ type: 'bid', team: i % 2 ? 'DEL' : 'KOL', amount: nextBid(admin.event) }); await all
    delays.push(performance.now() - started)
  }
  delays.sort((a, b) => a - b)
  console.log(`bid to all 120 screens: median ${delays[6].toFixed(0)} ms, worst ${delays.at(-1)!.toFixed(0)} ms`)
  assert.ok(delays.at(-1)! < 500)
  room.forEach((s) => assert.deepEqual(s.event.lot, admin.event.lot))
  room.forEach((s) => s.ws.terminate())
})
