import test from 'node:test'
import assert from 'node:assert/strict'
import { ROLES } from './types.ts'
import { TIER_POINTS, bidBlock, cheapestFinish, fairPrice, increment, limitFor, nextBid, scoreboard, statsOf, stockOf } from './rules.ts'
import { botBid, botNominate, reduceEvent } from './reducer.ts'
import { DEFAULT_RULES, makeCricketers, makeEvent, makePlayers, rng } from './seed.ts'

const none = { BAT: 0, WK: 0, AR: 0, FST: 0, SPN: 0 }

test('player pool matches the game plan', () => {
  const p = makePlayers()
  assert.equal(p.length, 160)
  assert.equal(new Set(p.map((x) => x.name)).size, 160)
  assert.deepEqual(['A*', 'A', 'B', 'C', 'D'].map((t) => p.filter((x) => x.tier === t).length), [16, 24, 40, 40, 40])
})
test('real cricketers keep the same balance, and cricket events use them', () => {
  const p = makeCricketers()
  assert.equal(new Set(p.map((x) => x.name)).size, 160)
  assert.deepEqual(stockOf(p), stockOf(makePlayers()))
  for (const x of p) assert.ok(x.name.length <= 32 && x.points >= TIER_POINTS[x.tier][0] && x.points <= TIER_POINTS[x.tier][1], x.name)
  assert.deepEqual(makeEvent('x', 'x', '').players, p)
  assert.deepEqual(makeEvent('x', 'x', '', 'business').players, makePlayers())
})
test('increments step at 5 and 10', () => assert.deepEqual([4.75, 5, 9.5, 10].map(increment), [0.25, 0.5, 0.5, 1]))
test('fair price passes through the published points', () => assert.deepEqual([37, 52, 67, 82, 95].map(fairPrice), [1.35, 2.7, 5.4, 9.45, 13.5]))
test('cheapest finish of an empty squad is 15 D players', () => assert.equal(cheapestFinish(DEFAULT_RULES, none, 0, 0, makePlayers()), 15))
test('cheapest finish fails without a keeper', () => assert.equal(cheapestFinish(DEFAULT_RULES, none, 0, 0, makePlayers().filter((p) => p.role !== 'WK')), null))
test('a keeper other teams need is protected', () => {
  const ev = makeEvent('x', 'x', '')
  const wk = ev.players.filter((p) => p.role === 'WK')
  ev.players = ev.players.filter((p) => p.role !== 'WK' || wk.indexOf(p) < 8)
  Object.assign(ev.players.find((p) => p.id === wk[0].id)!, { status: 'sold', soldTo: 'MUM', price: 2 })
  assert.equal(limitFor(ev, 'MUM', wk[1]).block, 'Needed by others')
  assert.equal(limitFor(ev, 'HYD', wk[1]).block, null)
})
test('over-limit bid is refused and logged; pause holds the clock; undo restores the purse', () => {
  let ev = reduceEvent(makeEvent('x', 'x', ''), { type: 'start' }, 0)
  ev = reduceEvent(ev, { type: 'bid', team: 'MUM', amount: 99 }, 100)
  assert.equal(ev.lot!.bids.length, 0); assert.equal(ev.log[0].kind, 'blocked')
  ev = reduceEvent(ev, { type: 'bid', team: 'MUM', amount: nextBid(ev) }, 1000)
  assert.equal(bidBlock(ev, 'MUM'), 'Leading')
  ev = reduceEvent(reduceEvent(ev, { type: 'pause' }, 3000), { type: 'resume' }, 60000)
  assert.equal(ev.lot!.deadline, 66000)
  ev = reduceEvent(ev, { type: 'tick' }, 66000)
  assert.equal(statsOf(ev, 'MUM').purse, 90)
  assert.equal(statsOf(reduceEvent(ev, { type: 'undo' }, 66001), 'MUM').purse, 100)
})
test('squad rules lock once live, clock rules do not', () => {
  const ev = reduceEvent(reduceEvent(makeEvent('x', 'x', ''), { type: 'start' }, 0), { type: 'rules', patch: { purse: 5, resetSecs: 6 } }, 1)
  assert.equal(ev.rules.purse, 100); assert.equal(ev.rules.resetSecs, 6)
})
test('50 full auctions all end with legal squads', () => {
  for (let seed = 0; seed < 50; seed++) {
    const rand = rng(seed)
    let ev = makeEvent('x', 'x', ''), t = 0
    ev.players = makePlayers(seed)
    ev = reduceEvent(ev, { type: 'start' }, t)
    for (let i = 0; i < 20000 && ev.status !== 'complete'; i++) {
      t += 1000
      if (ev.status === 'nominating') ev = reduceEvent(ev, botNominate(ev, () => false) ?? { type: 'accelerate' }, t)
      else ev = reduceEvent(ev, botBid(ev, rand, () => false) ?? { type: 'tick' }, t)
    }
    assert.equal(ev.status, 'complete')
    for (const team of ev.teams) {
      const s = statsOf(ev, team.id)
      assert.equal(s.squad.length, 15, `seed ${seed} ${team.id}`)
      assert.ok(s.purse >= 0 && s.aStar <= 3 && s.a <= 5)
      for (const r of ROLES) assert.ok(s.roles[r] >= DEFAULT_RULES.roleMin[r] && s.roles[r] <= DEFAULT_RULES.roleMax[r], `seed ${seed} ${team.id} ${r}`)
    }
    assert.ok(scoreboard(ev).every((s) => s.total <= 80))
  }
})
