import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { ROLES, type AuctionEvent } from '../src/engine/types.ts'
import { limitFor, openPlayers, playerOf, statsOf, stockOf, type Reserve } from '../src/engine/rules.ts'
import { reduceEvent } from '../src/engine/reducer.ts'
import { DEFAULT_RULES, makeEvent, makePlayers, numbered, rng } from '../src/engine/seed.ts'
import { playLot } from '../src/engine/play.ts'
import { canAllFinish, fullReserve, solve, usage } from './safe.ts'

const legal = (ev: AuctionEvent, label: string) => {
  for (const t of ev.teams) {
    const s = statsOf(ev, t.id)
    assert.equal(s.squad.length, 15, `${label} ${t.id} size`)
    assert.ok(s.purse >= 0 && s.aStar <= 3 && s.a <= 5, `${label} ${t.id} purse and tiers`)
    for (const r of ROLES) assert.ok(s.roles[r] >= DEFAULT_RULES.roleMin[r] && s.roles[r] <= DEFAULT_RULES.roleMax[r], `${label} ${t.id} ${r}`)
  }
}
/** Cut the pool to `size` players, keeping it just large enough for every team to finish. */
function scarce(ev: AuctionEvent, size: number, rand: () => number) {
  for (const p of [...ev.players].sort(() => rand() - 0.5)) {
    if (ev.players.length <= size) break
    const rest = ev.players.filter((x) => x.id !== p.id)
    if (canAllFinish(ev, rest)) ev.players = rest
  }
}

test('a cheap player another team needs to stay within its purse is protected', () => {
  const ev = makeEvent('x', 'x', '')
  ev.teams = ev.teams.slice(0, 2)
  ev.rules = { ...ev.rules, squad: 2, roleMin: { BAT: 0, WK: 0, AR: 0, FST: 0, SPN: 0 } }
  const p = (id: string, tier: 'A' | 'D', status: 'pool' | 'sold' = 'pool', soldTo?: string, price?: number) => ({ id, name: id, role: 'BAT' as const, tier, points: 40, status, soldTo, price })
  // Hyderabad has 1 Cr left, so the only D player has to stay available to it.
  ev.players = [p('d', 'D'), p('a1', 'A'), p('a2', 'A'), p('s1', 'A', 'sold', 'MUM', 10), p('s2', 'A', 'sold', 'HYD', 99)]
  assert.equal(limitFor(ev, 'MUM', playerOf(ev, 'd')).block, null, 'the light check misses this')
  assert.equal(limitFor(ev, 'MUM', playerOf(ev, 'd'), fullReserve).block, 'Needed by others')
  assert.equal(limitFor(ev, 'HYD', playerOf(ev, 'd'), fullReserve).max, 1)
  assert.equal(limitFor(ev, 'MUM', playerOf(ev, 'a1'), fullReserve).max, 90)
})

test('auctions with a scarce pool always finish with legal squads; shortcut matches the solver', () => {
  const samples: unknown[] = []
  let compared = 0, slowestLot = 0
  for (let seed = 0; seed < Number(process.env.SEEDS ?? 6); seed++) {
    const rand = rng(seed + 100)
    let ev = makeEvent('x', 'x', ''), t = 0
    ev.players = makePlayers(seed)
    if (seed % 3) scarce(ev, seed % 3 === 1 ? 120 : 126, rand)
    ev.players = numbered(ev.players, rand)
    ev = reduceEvent(ev, { type: 'start' }, t, fullReserve)
    const reserve: Reserve = (e, team, player) => {
      const fast = fullReserve(e, team, player)
      if (e.lotsPlayed % 12 === 5 && team === e.teams[e.lotsPlayed % 8].id) {
        const needs = e.teams.map((x) => { const q = statsOf(e, x.id), me = x.id === team; return { id: x.id, slots: q.slots - +me, purse: q.purse, aStar: q.aStar + +(me && player.tier === 'A*'), a: q.a + +(me && player.tier === 'A'), roles: { ...q.roles, [player.role]: q.roles[player.role] + +me } } })
        const stock = stockOf(openPlayers(e).filter((p) => p.id !== player.id)), exact = solve(e, needs, stock, team)
        assert.equal(typeof fast === 'string' ? null : fast, exact, `seed ${seed} ${player.id} ${team}`)
        samples.push({ needs, stock, team, exact }); compared++
      }
      return fast
    }
    while (ev.players.some((p) => p.status === 'pool') && ev.teams.some((x) => statsOf(ev, x.id).slots)) {
      const s = performance.now()
      ev = playLot(ev, rand, t += 200000, reserve)
      slowestLot = Math.max(slowestLot, performance.now() - s)
    }
    ev = reduceEvent(ev, { type: 'finish' }, t, fullReserve)
    legal(ev, `seed ${seed} pool ${ev.players.length}`)
  }
  assert.ok(compared > 10)
  assert.equal(usage.failed, 0)
  if (process.env.SAMPLES) writeFileSync(process.env.SAMPLES, JSON.stringify(samples))
  console.log({ compared, ...usage, slowestLot: Math.round(slowestLot) })
})
