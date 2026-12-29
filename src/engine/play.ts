import { ROLES, type AuctionEvent } from './types.ts'
import { fairPrice, nextBid, playerOf, quickReserve, statsOf, topOffers, type Reserve } from './rules.ts'
import { reduceEvent } from './reducer.ts'

/** What a made-up team would pay for the player on sale. Only used by tests and demos. */
function worth(ev: AuctionEvent, team: string, rand: () => number) {
  const p = playerOf(ev, ev.lot!.playerId), s = statsOf(ev, team), limit = ev.lot!.limits[team]
  if (limit.block) return 0
  const pacing = Math.min(1.5, Math.max(0.55, (s.purse - 8) / Math.max(1, s.slots) / 6.1))
  const owed = ROLES.reduce((n, r) => n + (r === p.role ? 0 : Math.max(0, ev.rules.roleMin[r] - s.roles[r])), 0)
  if (s.slots - 1 < owed) return 0
  return Math.min(limit.max, fairPrice(p.points) * (0.72 + 0.56 * rand()) * pacing)
}
/** Run one player from number to result, and return the event with the result showing. */
export function playLot(ev: AuctionEvent, rand: () => number, at: number, reserve: Reserve = quickReserve, sealed = rand() < 0.15): AuctionEvent {
  const nos = ev.players.filter((p) => p.status === 'pool').map((p) => p.no!)
  ev = reduceEvent(ev, { type: 'intro', no: nos[Math.floor(rand() * nos.length)], sealed }, at, reserve)
  const base = nextBid(ev), values = ev.teams.map((t) => ({ team: t.id, v: worth(ev, t.id, rand) })).filter((x) => x.v >= base)
  if (sealed) {
    for (const { team, v } of values) ev = reduceEvent(ev, { type: 'offer', team, amount: Math.floor(v * 4) / 4 }, at)
    ev = reduceEvent(ev, { type: 'reveal' }, at + 60000)
    return reduceEvent(ev, values.length ? { type: 'sell', team: topOffers(ev.lot!)[0].team } : { type: 'unsold' }, at + 90000)
  }
  for (;;) {
    const next = nextBid(ev), keen = values.filter((x) => x.v >= next && x.team !== ev.lot!.bids.at(-1)?.team)
    if (!keen.length) break
    ev = reduceEvent(ev, { type: 'bid', team: keen[Math.floor(rand() * keen.length)].team, amount: next }, at)
  }
  return reduceEvent(ev, ev.lot!.bids.length ? { type: 'sell' } : { type: 'unsold' }, at + 120000)
}
