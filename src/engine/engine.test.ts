import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { ROLES, type AuctionEvent } from './types.ts'
import { TIER_POINTS, categoryOf, cheapestFinish, clockText, fairPrice, increment, limitFor, lotClock, photoName, playerOf, scoreboard, statsOf, stockOf } from './rules.ts'
import { reduceEvent, refusal, type Command } from './reducer.ts'
import { DEFAULT_RULES, makeCricketers, makeEvent, makePlayers, practiceOf, rng, upgrade } from './seed.ts'
import { DROPPED } from './cricketers.ts'
import { playLot } from './play.ts'

const none = { BAT: 0, WK: 0, AR: 0, FST: 0, SPN: 0 }
const started = () => reduceEvent(makeEvent('x', 'x', ''), { type: 'start' }, 0)
const find = (ev: AuctionEvent, category: string) => ev.players.find((p) => categoryOf(p) === category && p.status === 'pool')!
const run = (ev: AuctionEvent, list: Command[], now = 1000) => list.reduce((e, c) => { assert.equal(refusal(e, c), null, JSON.stringify(c)); return reduceEvent(e, c, now) }, ev)

test('player pool matches the game plan', () => {
  const p = makePlayers()
  assert.equal(new Set(p.map((x) => x.name)).size, 160)
  assert.deepEqual(['A*', 'A', 'B', 'C', 'D'].map((t) => p.filter((x) => x.tier === t).length), [16, 24, 40, 40, 40])
})
test('real cricketers keep the same balance', () => {
  const p = makeCricketers()
  assert.equal(new Set(p.map((x) => x.name)).size, 160)
  assert.deepEqual(stockOf(p), stockOf(makePlayers()))
  for (const x of p) assert.ok(x.name.length <= 32 && x.points >= TIER_POINTS[x.tier][0] && x.points <= TIER_POINTS[x.tier][1], x.name)
})
test('every cricketer has a photo', () => {
  for (const p of makeCricketers()) for (const dir of ['', 'face/']) assert.ok(existsSync(`public/players/${dir}${photoName(p.name)}.webp`), p.name)
})
test('increments, fair price and cheapest finish', () => {
  assert.deepEqual([4.75, 5, 9.5, 10].map(increment), [0.25, 0.5, 0.5, 1])
  assert.deepEqual([37, 52, 67, 82, 95].map(fairPrice), [1.35, 2.7, 5.4, 9.45, 13.5])
  assert.equal(cheapestFinish(DEFAULT_RULES, none, 0, 0, makePlayers()), 15)
  assert.equal(cheapestFinish(DEFAULT_RULES, none, 0, 0, makePlayers().filter((p) => p.role !== 'WK')), null)
})
test('numbers are unique, random across categories, and different in a practice copy', () => {
  const ev = makeEvent('x', 'x', ''), nos = ev.players.map((p) => p.no!)
  assert.deepEqual([...nos].sort((a, b) => a - b), ev.players.map((_, i) => i + 1))
  assert.notDeepEqual(makeEvent('x', 'x', '').players.map((p) => p.no), nos)
  assert.notDeepEqual(practiceOf(ev, 'y').players.map((p) => p.no), nos)
  // Every tenth of the list holds a mix of roles.
  for (let i = 0; i < 160; i += 40) assert.ok(new Set(ev.players.filter((p) => p.no! > i && p.no! <= i + 40).map((p) => p.role)).size >= 4)
  assert.notDeepEqual(reduceEvent(ev, { type: 'shuffle' }, 0).players.map((p) => p.no), nos)
  assert.match(refusal(started(), { type: 'shuffle' })!, /fixed/)
})
test('a keeper other teams need is protected', () => {
  const ev = makeEvent('x', 'x', ''), wk = ev.players.filter((p) => p.role === 'WK')
  ev.players = ev.players.filter((p) => p.role !== 'WK' || wk.indexOf(p) < 8)
  Object.assign(ev.players.find((p) => p.id === wk[0].id)!, { status: 'sold', soldTo: 'MUM', price: 2 })
  assert.equal(limitFor(ev, 'MUM', wk[1]).block, 'Needed by others')
  assert.equal(limitFor(ev, 'HYD', wk[1]).block, null)
})
test('each category has its own time, and running out of time sells nobody', () => {
  let ev = started()
  ev = run(ev, [{ type: 'rules', patch: { clock: { ...ev.rules.clock, MQ: 360, SPN: 245 } } }])
  for (const [category, secs] of [['MQ', 360], ['SPN', 245]] as const) {
    let up = run(ev, [{ type: 'intro', no: find(ev, category).no!, sealed: false }], 5000)
    assert.equal(lotClock(up, 5000).left, secs * 1000)
    up = run(up, [{ type: 'bid', team: 'MUM', amount: 20 }])
    assert.equal(reduceEvent(up, { type: 'tick' }, 9e6), up)
    assert.equal(lotClock(up, 9e6).left, 0)
  }
  assert.equal(clockText(245000), '4:05')
})
test('the operator records bids: any higher amount, within the limit, never twice for one team', () => {
  let ev = started()
  const p = find(ev, 'BAT'), base = ev.rules.base[p.tier]
  assert.match(refusal(ev, { type: 'intro', no: 999, sealed: false })!, /no player number 999/)
  ev = run(ev, [{ type: 'intro', no: p.no!, sealed: false }])
  assert.match(refusal(ev, { type: 'intro', no: find(ev, 'WK').no!, sealed: false })!, /Finish this player/)
  assert.match(refusal(ev, { type: 'bid', team: 'MUM', amount: base - 0.5 })!, /base price/)
  assert.match(refusal(ev, { type: 'bid', team: 'MUM', amount: 99 })!, /can pay up to/)
  ev = run(ev, [{ type: 'bid', team: 'MUM', amount: base + 1.35 }])
  assert.match(refusal(ev, { type: 'bid', team: 'MUM', amount: 30 })!, /already leads/)
  assert.match(refusal(ev, { type: 'bid', team: 'HYD', amount: base + 1 })!, /more than/)
  ev = run(ev, [{ type: 'bid', team: 'HYD', amount: 20 }, { type: 'undo' }, { type: 'sell' }])
  assert.equal(statsOf(ev, 'MUM').spent, base + 1.35)
  assert.match(refusal(ev, { type: 'intro', no: p.no!, sealed: false })!, /already sold/)
  // Undo straight after a sale goes back to the bidding.
  ev = run(ev, [{ type: 'undo' }])
  assert.deepEqual([ev.lot!.phase, ev.lot!.bids.length, statsOf(ev, 'MUM').purse, ev.lotsPlayed, ev.playedMs], ['bidding', 1, 100, 0, 0])
})
test('a wrong number can be taken back, and unsold players can be called again', () => {
  let ev = started()
  const p = find(ev, 'FST')
  ev = run(ev, [{ type: 'intro', no: p.no!, sealed: false }, { type: 'cancel' }])
  assert.equal(ev.lot, null); assert.equal(playerOf(ev, p.id).status, 'pool')
  ev = run(ev, [{ type: 'intro', no: p.no!, sealed: false }, { type: 'unsold' }, { type: 'intro', no: p.no!, sealed: false }, { type: 'bid', team: 'DEL', amount: 12 }, { type: 'sell' }])
  assert.equal(playerOf(ev, p.id).soldTo, 'DEL')
})
test('sealed bids: highest wins, ties bid again, results run highest first', () => {
  let ev = started()
  const p = find(ev, 'AR')
  ev = run(ev, [{ type: 'intro', no: p.no!, sealed: true }])
  assert.match(refusal(ev, { type: 'bid', team: 'MUM', amount: 12 })!, /closed/)
  assert.match(refusal(ev, { type: 'offer', team: 'MUM', amount: 0.5 })!, /or more/)
  assert.match(refusal(ev, { type: 'offer', team: 'MUM', amount: 99 })!, /up to/)
  assert.match(refusal(ev, { type: 'sell' })!, /Reveal/)
  ev = run(ev, [{ type: 'offer', team: 'MUM', amount: 11 }, { type: 'offer', team: 'HYD', amount: 14 }, { type: 'offer', team: 'LKO', amount: 0 }, { type: 'offer', team: 'MUM', amount: 14 }])
  assert.deepEqual(ev.lot!.submitted, ['MUM', 'HYD', 'LKO'])
  ev = run(ev, [{ type: 'reveal' }])
  assert.deepEqual(ev.lot!.results!.map((o) => o.amount), [14, 14, 0]); assert.equal(ev.lot!.offers, undefined)
  assert.match(refusal(ev, { type: 'offer', team: 'DEL', amount: 20 })!, /closed/)
  assert.match(refusal(ev, { type: 'sell' })!, /tied/)
  ev = run(ev, [{ type: 'rebid' }])
  assert.match(refusal(ev, { type: 'offer', team: 'DEL', amount: 20 })!, /tied teams/)
  assert.match(refusal(ev, { type: 'offer', team: 'HYD', amount: 13 })!, /14 Cr or more/)
  // Mumbai does not answer, so its first bid stands.
  ev = run(ev, [{ type: 'offer', team: 'HYD', amount: 15.5 }, { type: 'reveal' }])
  assert.deepEqual(ev.lot!.results, [{ team: 'HYD', amount: 15.5 }, { team: 'MUM', amount: 14 }])
  ev = run(ev, [{ type: 'sell' }])
  assert.deepEqual([playerOf(ev, p.id).soldTo, playerOf(ev, p.id).price], ['HYD', 15.5])
  assert.ok(!JSON.stringify(run(ev, [{ type: 'undo' }]).lot).includes('"offers"'))
})
test('time breaks can be turned off, and end by themselves at the limit', () => {
  let ev = started()
  assert.match(refusal({ ...ev, rules: { ...ev.rules, breaks: false } }, { type: 'break', team: 'MUM' })!, /turned off/)
  ev = run(ev, [{ type: 'intro', no: 5, sealed: false }], 0)
  const left = lotClock(ev, 10000).left
  ev = run(ev, [{ type: 'break', team: 'MUM' }], 10000)
  assert.equal(reduceEvent(ev, { type: 'tick' }, 10000 + 119000).status, 'break')
  ev = reduceEvent(ev, { type: 'tick' }, 10000 + 120000)
  assert.deepEqual([ev.status, lotClock(ev, 130000).left], ['live', left])
  ev = run(ev, [{ type: 'break', team: 'MUM' }, { type: 'endBreak' }], 140000)
  assert.match(refusal(ev, { type: 'break', team: 'MUM' })!, /no breaks left/)
})
test('squad settings lock once live, clock and break settings do not', () => {
  const ev = started()
  assert.match(refusal(ev, { type: 'rules', patch: { purse: 5 } })!, /Locked/)
  assert.equal(run(ev, [{ type: 'rules', patch: { breakSecs: 60, breaks: false } }]).rules.breakSecs, 60)
})
test('an event saved by the earlier version opens with everything kept', () => {
  const { clock: _c, sealedSecs: _s, breaks: _b, breakCount: _n, breakSecs: _k, fillSquads: _f, ...rest } = DEFAULT_RULES, now = makeEvent('real', 'League', '2026-01-01')
  const old = { ...now, rules: { ...rest, purse: 120, openSecs: 10, timeouts: 3 }, round: 'main', queue: [], fast: false, autoNext: true, simulate: false,
    teams: now.teams.map(({ breaksUsed: _, ...t }) => ({ ...t, timeoutsUsed: 1, nominations: [], shortlist: ['p1'] })), players: now.players.map(({ no: _, ...p }) => p), log: [] }
  const ev = upgrade(old as unknown as AuctionEvent)
  assert.deepEqual([ev.rules.purse, ev.rules.breakCount, ev.rules.clock.MQ, ev.teams[0].breaksUsed, ev.status], [120, 3, 360, 1, 'setup'])
  assert.deepEqual(ev.players.map(({ no: _, ...p }) => p), old.players)
  assert.equal(new Set(ev.players.map((p) => p.no)).size, 160)
  assert.deepEqual(Object.keys(ev).sort(), Object.keys(now).sort())
  assert.equal(upgrade(ev), ev)
})
test('the untouched first pool is replaced by the one with photos, and only before the start', () => {
  const now = makeEvent('real', 'League', '2026-01-01'), old = { ...now, players: now.players.map((p, i) => (i < DROPPED.length ? { ...p, name: DROPPED[i] } : p)) }
  const swapped = upgrade(old), names = (ev: AuctionEvent) => ev.players.map((p) => p.name).sort()
  assert.deepEqual(names(swapped), names(now))
  assert.equal(new Set(swapped.players.map((p) => p.no)).size, 160)
  assert.equal(swapped.teams, old.teams)
  const paused = { ...old, status: 'paused' as const }, edited = { ...old, players: old.players.map((p, i) => (i === 40 ? { ...p, name: 'Someone New' } : p)) }, sold = { ...old, players: old.players.map((p, i) => (i === 3 ? { ...p, status: 'sold' as const } : p)) }
  for (const ev of [paused, edited, sold, now]) assert.equal(upgrade(ev), ev)
})
test('30 full auctions in random order all end with legal squads', () => {
  for (let seed = 0; seed < 30; seed++) {
    const rand = rng(seed)
    let ev = started()
    for (let i = 0; ev.players.some((p) => p.status === 'pool') && ev.teams.some((t) => statsOf(ev, t.id).slots); i++) ev = playLot(ev, rand, i * 200000)
    ev = run(ev, [{ type: 'finish' }])
    for (const team of ev.teams) {
      const s = statsOf(ev, team.id)
      assert.equal(s.squad.length, 15, `seed ${seed} ${team.id}`)
      assert.ok(s.purse >= 0 && s.aStar <= 3 && s.a <= 5)
      for (const r of ROLES) assert.ok(s.roles[r] >= DEFAULT_RULES.roleMin[r] && s.roles[r] <= DEFAULT_RULES.roleMax[r], `seed ${seed} ${team.id} ${r}`)
    }
    assert.ok(scoreboard(ev).every((s) => s.total <= 80))
    const again = run(ev, [{ type: 'reopen' }])
    assert.ok(again.players.every((p) => !p.filled)); assert.equal(again.status, 'live')
  }
})
