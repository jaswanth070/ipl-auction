import { ROLES, type AuctionEvent, type Db, type LogItem, type Player, type Rules, type Team } from './types.ts'
import { bidBlock, categoryOf, cr, limitFor, openPlayers, playerOf, quickReserve, statsOf, teamOf, topOffers, type Reserve } from './rules.ts'
import { numbered } from './seed.ts'

export type Command =
  | { type: 'start' } | { type: 'finish' } | { type: 'reopen' } | { type: 'pause' } | { type: 'resume' }
  | { type: 'intro'; no: number; sealed: boolean }
  | { type: 'mode'; sealed: boolean; seen?: string } | { type: 'cancel'; seen?: string }
  | { type: 'bid'; team: string; amount: number } | { type: 'offer'; team: string; amount: number }
  | { type: 'reveal'; seen?: string } | { type: 'rebid'; seen?: string }
  | { type: 'sell'; seen?: string; team?: string } | { type: 'unsold'; seen?: string } | { type: 'undo'; seen?: string }
  | { type: 'break'; team: string } | { type: 'endBreak' }
  | { type: 'set'; patch: Partial<Pick<AuctionEvent, 'screen' | 'name' | 'date' | 'skin'>> }
  | { type: 'rules'; patch: Partial<Rules> }
  | { type: 'team'; id: string; patch: Partial<Team> }
  | { type: 'savePlayer'; player: Player } | { type: 'removePlayer'; id: string } | { type: 'shuffle' }
  | { type: 'online'; teams: string[] }
  | { type: 'tick' }
  | { type: 'createEvent'; event: AuctionEvent } | { type: 'openEvent'; id: string }

export const LIVE_RULES: (keyof Rules)[] = ['clock', 'sealedSecs', 'breaks', 'breakCount', 'breakSecs', 'fillSquads']

const log = (ev: AuctionEvent, now: number, kind: LogItem['kind'], text: string, team?: string): AuctionEvent =>
  ({ ...ev, seq: ev.seq + 1, log: [{ id: ev.seq + 1, at: now, kind, text, team }, ...ev.log].slice(0, 400) })
const patchPlayer = (ev: AuctionEvent, id: string, patch: Partial<Player>) => ({ ...ev, players: ev.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) })
const patchTeam = (ev: AuctionEvent, id: string, patch: Partial<Team>) => ({ ...ev, teams: ev.teams.map((t) => (t.id === id ? { ...t, ...patch } : t)) })

export const limitsFor = (ev: AuctionEvent, player: Player, reserve: Reserve) => Object.fromEntries(ev.teams.map((t) => [t.id, limitFor(ev, t.id, player, reserve)]))
export const biddingOpen = (ev: AuctionEvent) => ev.lot?.phase === 'bidding'
/** A player is up and has no result yet. */
export const undecided = (ev: AuctionEvent) => ev.lot?.phase === 'bidding' || ev.lot?.phase === 'revealed'

/** Identifies what an operator was looking at, so a late click cannot act on something newer. */
export const lotKey = (ev: AuctionEvent) => (ev.lot ? [ev.lot.playerId, ev.lot.phase, ev.lot.sealed ? 's' : 'o', ev.lot.bids.length, ev.lot.among?.length ?? 0, ev.lot.revealedAt ?? 0].join(':') : 'none')

const STALE = 'That just changed. Check and try again'
const lastSale = (ev: AuctionEvent) => ev.players.filter((p) => p.soldAt && !p.filled).sort((a, b) => b.soldAt! - a.soldAt!)[0] as Player | undefined

/** Why a command cannot run right now, or null when it can. */
export function refusal(ev: AuctionEvent, c: Command): string | null {
  const lot = ev.lot, live = ev.status === 'live'
  if ('seen' in c && c.seen !== undefined && c.seen !== lotKey(ev)) return STALE
  switch (c.type) {
    case 'start': return ev.status !== 'setup' ? 'Already started' : ev.players.length ? null : 'Add players first'
    case 'finish': return !live && ev.status !== 'paused' ? 'The auction is not running' : undecided(ev) ? 'Finish this player first' : null
    case 'reopen': return ev.status === 'complete' ? null : 'The auction is not finished'
    case 'pause': return live ? null : 'The auction is not running'
    case 'resume': return ev.status === 'paused' ? null : 'The auction is not paused'
    case 'intro': {
      if (!live) return ev.status === 'setup' ? 'Start the auction first' : 'The auction is not running'
      if (undecided(ev)) return 'Finish this player first'
      const p = ev.players.find((x) => x.no === c.no)
      return !p ? `There is no player number ${c.no}` : p.status === 'sold' ? `Number ${c.no} is already sold` : null
    }
    case 'mode':
      if (!live || !biddingOpen(ev) || lot!.sealed === c.sealed) return STALE
      return lot!.bids.length ? 'Undo the bids first' : null
    case 'cancel': return undecided(ev) ? null : 'No player is up'
    case 'bid': {
      if (!live || !biddingOpen(ev) || lot!.sealed) return 'Bidding is closed'
      const top = lot!.bids.at(-1), base = ev.rules.base[playerOf(ev, lot!.playerId).tier]
      if (top?.team === c.team) return `${teamOf(ev, c.team).name} already leads`
      if (top ? c.amount <= top.amount : c.amount < base) return top ? `The bid must be more than ${cr(top.amount)} Cr` : `The base price is ${cr(base)} Cr`
      const why = bidBlock(ev, c.team, c.amount)
      return !why ? null : why === 'Over limit' ? `${teamOf(ev, c.team).name} can pay up to ${cr(lot!.limits[c.team].max)} Cr` : `${teamOf(ev, c.team).name}: ${why}`
    }
    case 'offer': {
      if (!live || !biddingOpen(ev) || !lot!.sealed) return 'Sealed bids are closed'
      const l = lot!.limits[c.team], least = lot!.floor ?? ev.rules.base[playerOf(ev, lot!.playerId).tier]
      if (lot!.among && !lot!.among.includes(c.team)) return 'Only the tied teams bid again'
      if (l.block) return l.block
      if (c.amount === 0) return lot!.among ? `Bid ${cr(least)} Cr or more` : null
      return c.amount < least ? `Bid ${cr(least)} Cr or more` : c.amount > l.max ? `You can pay up to ${cr(l.max)} Cr` : null
    }
    case 'reveal': return live && biddingOpen(ev) && lot!.sealed ? null : STALE
    case 'rebid': return live && lot?.phase === 'revealed' && topOffers(lot).length > 1 ? null : STALE
    case 'sell': {
      if (!live || !undecided(ev)) return STALE
      if (!lot!.sealed) return lot!.bids.length ? null : 'Nobody has bid yet'
      if (lot!.phase !== 'revealed') return 'Reveal the bids first'
      const top = topOffers(lot!)
      if (!top.length) return 'Nobody bid'
      return top.length > 1 && !top.some((o) => o.team === c.team) ? 'Choose one of the tied teams' : null
    }
    case 'unsold':
      if (!live || !undecided(ev)) return STALE
      if (lot!.sealed && lot!.phase === 'bidding') return 'Reveal the bids first'
      return lot!.bids.length || (lot!.results && topOffers(lot!).length) ? 'There is a bid on this player' : null
    case 'undo':
      if (!live && ev.status !== 'paused') return 'Nothing to undo'
      if (undecided(ev)) return lot!.bids.length ? null : 'Nothing to undo'
      return lot || lastSale(ev) ? null : 'Nothing to undo'
    case 'break':
      if (!ev.rules.breaks) return 'Time breaks are turned off'
      return !live ? 'The auction is not running' : teamOf(ev, c.team).breaksUsed >= ev.rules.breakCount ? `${teamOf(ev, c.team).name} has no breaks left` : null
    case 'endBreak': return ev.status === 'break' ? null : 'There is no break'
    case 'rules': return ev.status !== 'setup' && Object.keys(c.patch).some((k) => !LIVE_RULES.includes(k as keyof Rules)) ? 'Locked once the auction starts' : null
    case 'shuffle': return ev.status === 'setup' ? null : 'Numbers are fixed once the auction starts'
    case 'savePlayer': case 'removePlayer': {
      const id = c.type === 'savePlayer' ? c.player.id : c.id, old = ev.players.find((p) => p.id === id)
      return ev.status === 'complete' ? 'The auction is complete' : old && (old.status === 'sold' || lot?.playerId === old.id) ? 'That player is locked' : null
    }
    default: return null
  }
}

/** Fill any open places at base price from the players still available. */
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
      ev = log(patchPlayer(ev, pick.id, { status: 'sold', soldTo: s.id, price, soldAt: now, filled: true }), now, 'sold', `${pick.name} added at ${cr(price)} Cr`, s.id)
      done = true
      break
    }
    if (!done) break
  }
  return ev
}

const hold = (ev: AuctionEvent, now: number) => ({ ...ev, heldMs: ev.lot ? Math.max(0, ev.lot.deadline - now) : 0 })
function resume(ev: AuctionEvent, now: number): AuctionEvent {
  const next: AuctionEvent = { ...ev, status: 'live', breakTeam: undefined, breakEnds: undefined }
  if (!ev.lot) return next
  const deadline = now + ev.heldMs
  // Shift the start as well, so held time does not count as time spent on the player.
  return { ...next, lot: { ...ev.lot, deadline, startedAt: ev.lot.startedAt + Math.max(0, deadline - ev.lot.deadline) } }
}
function close(ev: AuctionEvent, now: number, win?: { team: string; amount: number }): AuctionEvent {
  const lot = ev.lot!, p = playerOf(ev, lot.playerId), took = Math.max(0, now - lot.startedAt)
  const base = { ...ev, playedMs: ev.playedMs + took, lotsPlayed: ev.lotsPlayed + 1 }
  if (!win) return log({ ...patchPlayer(base, p.id, { status: 'unsold' }), lot: { ...lot, phase: 'unsold', took } }, now, 'unsold', p.name)
  return log({ ...patchPlayer(base, p.id, { status: 'sold', soldTo: win.team, price: win.amount, soldAt: now }), lot: { ...lot, phase: 'sold', took, bids: lot.sealed ? [{ ...win, at: now }] : lot.bids } },
    now, 'sold', `${p.name} ${cr(win.amount)} Cr${lot.sealed ? ', sealed bid' : ''}`, win.team)
}

export function reduceEvent(ev: AuctionEvent, c: Command, now: number, reserve: Reserve = quickReserve): AuctionEvent {
  if (refusal(ev, c)) return ev
  const lot = ev.lot!
  switch (c.type) {
    case 'start': return log({ ...ev, status: 'live' }, now, 'admin', 'Auction started')
    case 'finish': return log({ ...(ev.rules.fillSquads ? completeSquads(ev, now, reserve) : ev), lot: null, status: 'complete' }, now, 'admin', 'Auction finished')
    case 'reopen': return log({ ...ev, status: 'live', players: ev.players.map((p) => (p.filled ? { ...p, status: 'pool', soldTo: undefined, price: undefined, soldAt: undefined, filled: undefined } : p)) }, now, 'admin', 'Auction reopened')
    case 'pause': return { ...hold(ev, now), status: 'paused' }
    case 'resume': return resume(ev, now)
    case 'intro': {
      const player = ev.players.find((p) => p.no === c.no)!
      const window = (c.sealed ? ev.rules.sealedSecs : ev.rules.clock[categoryOf(player)]) * 1000
      return { ...ev, screen: 'auction', lot: { playerId: player.id, sealed: c.sealed, phase: 'bidding', bids: [], submitted: [], startedAt: now, window, deadline: now + window, took: 0, limits: limitsFor(ev, player, reserve), ...(c.sealed && { offers: {} }) } }
    }
    case 'mode': {
      const window = (c.sealed ? ev.rules.sealedSecs : ev.rules.clock[categoryOf(playerOf(ev, lot.playerId))]) * 1000
      return { ...ev, lot: { ...lot, sealed: c.sealed, offers: c.sealed ? {} : undefined, submitted: [], among: undefined, floor: undefined, window, deadline: now + window } }
    }
    case 'cancel': return { ...ev, lot: null }
    case 'bid': return { ...ev, lot: { ...lot, bids: [...lot.bids, { team: c.team, amount: c.amount, at: now }] } }
    case 'offer': return { ...ev, lot: { ...lot, offers: { ...lot.offers, [c.team]: c.amount }, submitted: lot.submitted.includes(c.team) ? lot.submitted : [...lot.submitted, c.team] } }
    case 'reveal': {
      const offers = { ...Object.fromEntries((lot.among ?? []).map((t) => [t, lot.floor!])), ...lot.offers }
      const results = ev.teams.filter((t) => offers[t.id] !== undefined).map((t) => ({ team: t.id, amount: offers[t.id] })).sort((a, b) => b.amount - a.amount)
      return { ...ev, lot: { ...lot, phase: 'revealed', offers: undefined, results, revealedAt: now } }
    }
    case 'rebid': {
      const top = topOffers(lot), window = ev.rules.sealedSecs * 1000
      return { ...ev, lot: { ...lot, phase: 'bidding', offers: {}, submitted: [], results: undefined, revealedAt: undefined, among: top.map((o) => o.team), floor: top[0].amount, window, deadline: now + window } }
    }
    case 'sell': {
      const top = lot.sealed ? topOffers(lot) : [], win = !lot.sealed ? lot.bids.at(-1)! : top.length > 1 ? top.find((o) => o.team === c.team)! : top[0]
      return close(ev, now, { team: win.team, amount: win.amount })
    }
    case 'unsold': return close(ev, now)
    case 'undo': {
      if (undecided(ev)) return { ...ev, lot: { ...lot, bids: lot.bids.slice(0, -1) } }
      const clear = { status: 'pool' as const, soldTo: undefined, price: undefined, soldAt: undefined }
      // Straight after a result, go back to the moment before it. Later on, just return the last player to the pool.
      if (lot) {
        const back = { ...lot, phase: lot.sealed ? 'revealed' as const : 'bidding' as const, bids: lot.sealed ? [] : lot.bids, took: 0 }
        return log({ ...patchPlayer(ev, lot.playerId, clear), lot: back, playedMs: Math.max(0, ev.playedMs - lot.took), lotsPlayed: ev.lotsPlayed - 1 }, now, 'admin', `Result undone: ${playerOf(ev, lot.playerId).name}`)
      }
      const last = lastSale(ev)!
      return log(patchPlayer(ev, last.id, clear), now, 'admin', `Sale undone: ${last.name}`)
    }
    case 'break':
      return log({ ...patchTeam(hold(ev, now), c.team, { breaksUsed: teamOf(ev, c.team).breaksUsed + 1 }), status: 'break', breakTeam: c.team, breakEnds: now + ev.rules.breakSecs * 1000 }, now, 'break', 'Time break', c.team)
    case 'endBreak': return resume(ev, now)
    case 'set': return { ...ev, ...c.patch }
    case 'rules': return { ...ev, rules: { ...ev.rules, ...c.patch } }
    case 'team': return patchTeam(ev, c.id, c.patch)
    case 'shuffle': return { ...ev, players: numbered(ev.players) }
    case 'savePlayer': {
      const old = ev.players.find((p) => p.id === c.player.id)
      if (old) return patchPlayer(ev, old.id, { ...c.player, no: old.no })
      return { ...ev, players: [...ev.players, { ...c.player, status: 'pool', no: Math.max(0, ...ev.players.map((p) => p.no!)) + 1 }] }
    }
    case 'removePlayer': return { ...ev, players: ev.players.filter((x) => x.id !== c.id) }
    case 'online': return { ...ev, online: c.teams }
    // The clock never sells a player. It only ends a break that has used its full time.
    case 'tick': return ev.status === 'break' && now >= ev.breakEnds! ? resume(ev, now) : ev
    default: return ev
  }
}

export function reduce(db: Db, c: Command, now: number, reserve: Reserve = quickReserve): Db {
  if (c.type === 'createEvent') return { activeId: c.event.id, events: { ...db.events, [c.event.id]: c.event } }
  if (c.type === 'openEvent') return db.events[c.id] ? { ...db, activeId: c.id } : db
  const ev = db.events[db.activeId], next = reduceEvent(ev, c, now, reserve)
  return next === ev ? db : { ...db, events: { ...db.events, [ev.id]: next } }
}
