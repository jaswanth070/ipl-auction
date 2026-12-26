import { ROLES, type AuctionEvent, type Db, type LogItem, type Player, type Rules, type Team } from './types.ts'
import { bidBlock, cr, fairPrice, limitFor, nextBid, onLadder, openPlayers, playerOf, quickReserve, statsOf, teamOf, type Reserve } from './rules.ts'

export type Command =
  | { type: 'start' } | { type: 'next' } | { type: 'pause' } | { type: 'resume' } | { type: 'hammer'; seen?: string } | { type: 'undo'; seen?: string } | { type: 'accelerate' }
  | { type: 'bid'; team: string; amount: number }
  | { type: 'timeout'; team: string } | { type: 'endTimeout' }
  | { type: 'nominate'; team: string; player: string } | { type: 'shortlist'; team: string; player: string }
  | { type: 'set'; patch: Partial<Pick<AuctionEvent, 'fast' | 'autoNext' | 'simulate' | 'screen' | 'name' | 'date' | 'skin'>> }
  | { type: 'rules'; patch: Partial<Rules> }
  | { type: 'team'; id: string; patch: Partial<Team> }
  | { type: 'savePlayer'; player: Player } | { type: 'removePlayer'; id: string }
  | { type: 'online'; teams: string[] }
  | { type: 'tick' }
  | { type: 'createEvent'; event: AuctionEvent } | { type: 'openEvent'; id: string }

export const LIVE_RULES: (keyof Rules)[] = ['openSecs', 'resetSecs', 'lateSecs', 'lateAfter', 'fastOpenSecs', 'fastResetSecs', 'timeouts', 'timeoutSecs', 'nominations', 'planMinutes']

const log = (ev: AuctionEvent, now: number, kind: LogItem['kind'], text: string, team?: string): AuctionEvent =>
  ({ ...ev, seq: ev.seq + 1, log: [{ id: ev.seq + 1, at: now, kind, text, team }, ...ev.log].slice(0, 400) })
const patchPlayer = (ev: AuctionEvent, id: string, patch: Partial<Player>) => ({ ...ev, players: ev.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) })
const patchTeam = (ev: AuctionEvent, id: string, patch: Partial<Team>) => ({ ...ev, teams: ev.teams.map((t) => (t.id === id ? { ...t, ...patch } : t)) })

/** Auction order: marquee, batters, all-rounders, keepers, fast bowlers, spinners. */
export function buildQueue(players: Player[]) {
  const pool = players.filter((p) => p.status === 'pool')
  const sets = [pool.filter((p) => p.tier === 'A*'), ...(['BAT', 'AR', 'WK', 'FST', 'SPN'] as const).map((r) => pool.filter((p) => p.role === r && p.tier !== 'A*'))]
  return sets.flat().map((p) => p.id)
}

export const limitsFor = (ev: AuctionEvent, player: Player, reserve: Reserve) => Object.fromEntries(ev.teams.map((t) => [t.id, limitFor(ev, t.id, player, reserve)]))

/** Identifies what an operator was looking at, so a late click cannot act on something newer. */
export const lotKey = (ev: AuctionEvent) => (ev.lot ? `${ev.lot.playerId}:${ev.lot.phase}:${ev.lot.bids.length}` : 'none')

function startLot(ev: AuctionEvent, now: number, reserve: Reserve): AuctionEvent {
  const [id, ...queue] = ev.queue
  if (!id) return endRound(ev, now, reserve)
  const player = playerOf(ev, id)
  const limits = limitsFor(ev, player, reserve)
  const anyone = Object.values(limits).some((l) => !l.block)
  const window = anyone ? (ev.fast ? ev.rules.fastOpenSecs : ev.rules.openSecs) * 1000 : 1500
  return { ...ev, status: 'live', queue, lot: { playerId: id, phase: 'open', bids: [], startedAt: now, window, deadline: now + window, limits } }
}

function endRound(ev: AuctionEvent, now: number, reserve: Reserve): AuctionEvent {
  const spaces = ev.teams.some((t) => statsOf(ev, t.id).slots > 0)
  if (ev.round === 'main' && spaces) return log({ ...ev, lot: null, status: 'nominating' }, now, 'admin', 'Nominations open for the accelerated round')
  return log({ ...completeSquads(ev, now, reserve), lot: null, status: 'complete' }, now, 'admin', 'Auction complete, squads locked')
}

/** Fill any open slots at base price from the players still available. */
export function completeSquads(ev: AuctionEvent, now: number, reserve: Reserve = quickReserve): AuctionEvent {
  for (let guard = 0; guard < 200; guard++) {
    const open = openPlayers(ev).sort((a, b) => b.points - a.points)
    // Teams still short of a role minimum pick first.
    const short = ev.teams.map((t) => statsOf(ev, t.id)).filter((s) => s.slots > 0)
      .map((s) => ({ s, gap: ROLES.reduce((n, r) => n + Math.max(0, ev.rules.roleMin[r] - s.roles[r]), 0) })).sort((a, b) => b.gap - a.gap)
    let done = false
    for (const { s } of short) {
      const pick = open.find((p) => { const l = limitFor(ev, s.id, p, reserve); return !l.block && l.max >= ev.rules.base[p.tier] })
      if (!pick) continue
      const price = ev.rules.base[pick.tier]
      ev = log(patchPlayer(ev, pick.id, { status: 'sold', soldTo: s.id, price, soldAt: now }), now, 'sold', `${pick.name} assigned at ${cr(price)} Cr`, s.id)
      done = true
      break
    }
    if (!done) break
  }
  return ev
}

function closeLot(ev: AuctionEvent, now: number): AuctionEvent {
  const lot = ev.lot!
  const p = playerOf(ev, lot.playerId), top = lot.bids[lot.bids.length - 1]
  const base = { ...ev, playedMs: ev.playedMs + (now - lot.startedAt) + 4000, lotsPlayed: ev.lotsPlayed + 1 }
  if (!top) return log({ ...patchPlayer(base, p.id, { status: 'unsold' }), lot: { ...lot, phase: 'unsold', window: 2500, deadline: now + 2500 } }, now, 'unsold', p.name)
  return log({ ...patchPlayer(base, p.id, { status: 'sold', soldTo: top.team, price: top.amount, soldAt: now }), lot: { ...lot, phase: 'sold', window: 4000, deadline: now + 4000 } },
    now, 'sold', `${p.name} ${cr(top.amount)} Cr`, top.team)
}

export const biddingOpen = (ev: AuctionEvent) => ev.lot?.phase === 'open' || ev.lot?.phase === 'bidding'
const hold = (ev: AuctionEvent, now: number) => ({ ...ev, heldMs: ev.lot ? Math.max(0, ev.lot.deadline - now) : 0 })
function resume(ev: AuctionEvent, now: number): AuctionEvent {
  const next: AuctionEvent = { ...ev, status: 'live', timeoutTeam: undefined, timeoutEnds: undefined }
  if (!ev.lot) return next
  const deadline = now + ev.heldMs
  // Shift the start as well, so held time does not count towards pace.
  return { ...next, lot: { ...ev.lot, deadline, startedAt: ev.lot.startedAt + (deadline - ev.lot.deadline) } }
}

export function reduceEvent(ev: AuctionEvent, c: Command, now: number, reserve: Reserve = quickReserve): AuctionEvent {
  const locked = ev.status !== 'setup'
  switch (c.type) {
    case 'start':
      return ev.status === 'setup' && ev.players.length ? startLot(log({ ...ev, queue: buildQueue(ev.players) }, now, 'admin', 'Auction started'), now, reserve) : ev
    case 'next':
      return ev.status === 'live' && !biddingOpen(ev) ? startLot(ev, now, reserve) : ev
    case 'pause':
      return ev.status === 'live' ? { ...hold(ev, now), status: 'paused' } : ev
    case 'resume':
      return ev.status === 'paused' ? resume(ev, now) : ev
    case 'hammer':
      if (c.seen !== undefined && c.seen !== lotKey(ev)) return ev
      return ev.status === 'live' && biddingOpen(ev) ? closeLot(ev, now) : ev
    case 'undo': {
      if (c.seen !== undefined && c.seen !== lotKey(ev)) return ev
      if (ev.status !== 'live' && ev.status !== 'paused') return ev
      if (biddingOpen(ev) && ev.lot!.bids.length) {
        const bids = ev.lot!.bids.slice(0, -1), window = ev.rules.resetSecs * 1000
        const undone = { ...ev, heldMs: window, lot: { ...ev.lot!, bids, phase: bids.length ? 'bidding' as const : 'open' as const, window, deadline: now + window } }
        return log(undone, now, 'admin', 'Last bid withdrawn')
      }
      const last = ev.players.filter((p) => p.soldAt).sort((a, b) => b.soldAt! - a.soldAt!)[0]
      if (!last) return ev
      const current = biddingOpen(ev) ? [ev.lot!.playerId] : []
      const back = patchPlayer(ev, last.id, { status: 'pool', soldTo: undefined, price: undefined, soldAt: undefined })
      return log({ ...back, lot: null, status: 'live', queue: [last.id, ...current, ...ev.queue] }, now, 'admin', `Sale reversed: ${last.name}`)
    }
    case 'bid': {
      if (ev.lot && now > ev.lot.deadline) return ev
      const why = !onLadder(ev, c.amount) ? 'Closed' : bidBlock(ev, c.team, c.amount)
      if (why) return why === 'Closed' || why === 'Leading' ? ev : log(ev, now, 'blocked', `${cr(c.amount)} Cr bid blocked: ${why.toLowerCase()}`, c.team)
      const lot = ev.lot!, bids = [...lot.bids, { team: c.team, amount: c.amount, at: now }]
      const r = ev.rules
      const next: AuctionEvent = { ...ev, lot: { ...lot, bids, phase: 'bidding' } }
      const rival = ev.teams.some((t) => t.id !== c.team && !bidBlock(next, t.id))
      const window = !rival ? 1500 : (ev.fast ? r.fastResetSecs : bids.length > r.lateAfter ? r.lateSecs : r.resetSecs) * 1000
      return { ...next, lot: { ...next.lot!, window, deadline: now + window } }
    }
    case 'timeout': {
      const t = teamOf(ev, c.team)
      if (ev.status !== 'live' || t.timeoutsUsed >= ev.rules.timeouts) return ev
      const held = patchTeam(hold(ev, now), c.team, { timeoutsUsed: t.timeoutsUsed + 1 })
      return log({ ...held, status: 'timeout', timeoutTeam: c.team, timeoutEnds: now + ev.rules.timeoutSecs * 1000 }, now, 'timeout', 'Time-out', c.team)
    }
    case 'endTimeout':
      return ev.status === 'timeout' ? resume(ev, now) : ev
    case 'nominate': {
      const t = teamOf(ev, c.team)
      if (ev.status !== 'nominating' || playerOf(ev, c.player).status !== 'unsold' || statsOf(ev, c.team).slots === 0) return ev
      const has = t.nominations.includes(c.player)
      if (!has && t.nominations.length >= ev.rules.nominations) return ev
      return patchTeam(ev, c.team, { nominations: has ? t.nominations.filter((x) => x !== c.player) : [...t.nominations, c.player] })
    }
    case 'accelerate': {
      if (ev.status !== 'nominating') return ev
      const queue = [...new Set(ev.teams.flatMap((t) => t.nominations))]
      return startLot(log({ ...ev, round: 'accelerated', queue }, now, 'admin', 'Accelerated round started'), now, reserve)
    }
    case 'shortlist': {
      const list = teamOf(ev, c.team).shortlist
      return patchTeam(ev, c.team, { shortlist: list.includes(c.player) ? list.filter((x) => x !== c.player) : [...list, c.player] })
    }
    case 'set': return { ...ev, ...c.patch }
    case 'rules': {
      const patch = locked ? Object.fromEntries(Object.entries(c.patch).filter(([k]) => LIVE_RULES.includes(k as keyof Rules))) : c.patch
      return { ...ev, rules: { ...ev.rules, ...patch } }
    }
    case 'team': return patchTeam(ev, c.id, c.patch)
    case 'savePlayer': {
      const old = ev.players.find((p) => p.id === c.player.id)
      if (old) return old.status === 'sold' || ev.lot?.playerId === old.id ? ev : patchPlayer(ev, old.id, c.player)
      const late = ev.status === 'nominating' || ev.round === 'accelerated'
      return { ...ev, players: [...ev.players, { ...c.player, status: late ? 'unsold' : 'pool' }], queue: locked && !late ? [...ev.queue, c.player.id] : ev.queue }
    }
    case 'removePlayer': {
      const p = playerOf(ev, c.id)
      if (!p || p.status === 'sold' || ev.lot?.playerId === p.id) return ev
      return {
        ...ev, players: ev.players.filter((x) => x.id !== c.id), queue: ev.queue.filter((x) => x !== c.id),
        teams: ev.teams.map((t) => ({ ...t, shortlist: t.shortlist.filter((x) => x !== c.id), nominations: t.nominations.filter((x) => x !== c.id) })),
      }
    }
    case 'online': return { ...ev, online: c.teams }
    case 'tick': {
      if (ev.status === 'timeout' && now >= ev.timeoutEnds!) return resume(ev, now)
      if (ev.status !== 'live' || !ev.lot || now < ev.lot.deadline) return ev
      if (biddingOpen(ev)) return closeLot(ev, now)
      return ev.autoNext ? startLot(ev, now, reserve) : ev
    }
    default: return ev
  }
}

export function reduce(db: Db, c: Command, now: number, reserve: Reserve = quickReserve): Db {
  if (c.type === 'createEvent') return { activeId: c.event.id, events: { ...db.events, [c.event.id]: c.event } }
  if (c.type === 'openEvent') return db.events[c.id] ? { ...db, activeId: c.id } : db
  const ev = db.events[db.activeId], next = reduceEvent(ev, c, now, reserve)
  return next === ev ? db : { ...db, events: { ...db.events, [ev.id]: next } }
}

const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 10000) / 10000 }

/** What a simulated team would pay for the current player. */
export function botLimit(ev: AuctionEvent, teamId: string) {
  const p = playerOf(ev, ev.lot!.playerId), s = statsOf(ev, teamId)
  const pacing = Math.min(1.5, Math.max(0.55, (s.purse - 8) / Math.max(1, s.slots) / 6.1))
  // Hold back slots for role minimums that are still open.
  const owed = ROLES.reduce((n, r) => n + (r === p.role ? 0 : Math.max(0, ev.rules.roleMin[r] - s.roles[r])), 0)
  if (s.slots - 1 < owed) return 0
  const need = s.roles[p.role] < ev.rules.roleMin[p.role] ? 1.15 : 0.92
  return Math.min(ev.lot!.limits[teamId].max, fairPrice(p.points) * (0.72 + 0.56 * hash(teamId + p.id)) * pacing * need)
}
export function botBid(ev: AuctionEvent, rand: () => number, skip: (team: string) => boolean): Command | null {
  if (!ev.lot || !biddingOpen(ev) || ev.status !== 'live') return null
  const amount = nextBid(ev)
  const keen = ev.teams.filter((t) => !skip(t.id) && !bidBlock(ev, t.id, amount) && botLimit(ev, t.id) >= amount)
  return keen.length ? { type: 'bid', team: keen[Math.floor(rand() * keen.length)].id, amount } : null
}
export function botNominate(ev: AuctionEvent, skip: (team: string) => boolean): Command | null {
  for (const t of ev.teams) {
    if (skip(t.id) || t.nominations.length >= ev.rules.nominations || statsOf(ev, t.id).slots === 0) continue
    const pick = ev.players.filter((p) => p.status === 'unsold' && !t.nominations.includes(p.id) && !limitFor(ev, t.id, p).block).sort((a, b) => hash(t.id + b.id) - hash(t.id + a.id))[0]
    if (pick) return { type: 'nominate', team: t.id, player: pick.id }
  }
  return null
}
