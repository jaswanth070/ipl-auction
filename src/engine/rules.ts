import { ROLES, type AuctionEvent, type Category, type Limit, type Lot, type Player, type Role, type Rules, type Tier } from './types.ts'

export const ROLE_NAMES = {
  cricket: { BAT: 'Batters', WK: 'Wicketkeepers', AR: 'All-rounders', FST: 'Fast bowlers', SPN: 'Spinners' },
  business: { BAT: 'Growth', WK: 'Risk', AR: 'Generalists', FST: 'Delivery', SPN: 'Analytics' },
} as const
export const ROLE_ONE = {
  cricket: { BAT: 'Batter', WK: 'Wicketkeeper', AR: 'All-rounder', FST: 'Fast bowler', SPN: 'Spinner' },
  business: { BAT: 'Growth', WK: 'Risk', AR: 'Generalist', FST: 'Delivery', SPN: 'Analytics' },
} as const
export const CATEGORY_NAMES = {
  cricket: { MQ: 'Marquee', ...ROLE_NAMES.cricket }, business: { MQ: 'Marquee', ...ROLE_NAMES.business },
} as const
export const categoryOf = (p: Player): Category => (p.tier === 'A*' ? 'MQ' : p.role)
export const ROLE_SHORT = {
  cricket: { BAT: 'Bat', WK: 'Keeper', AR: 'All-r', FST: 'Fast', SPN: 'Spin' },
  business: { BAT: 'Growth', WK: 'Risk', AR: 'General', FST: 'Delivery', SPN: 'Analytics' },
} as const

export const TIER_POINTS: Record<Tier, [number, number]> = { 'A*': [90, 100], A: [75, 89], B: [60, 74], C: [45, 59], D: [30, 44] }

/** Suggested step to the next bid. The operator can type any higher amount. */
export const increment = (bid: number) => (bid < 5 ? 0.25 : bid < 10 ? 0.5 : 1)

/** What a player's points are worth. Only used for the Value marks and the admin's results page. */
const CURVE: [number, number][] = [[30, 1.08], [37, 1.35], [52, 2.7], [67, 5.4], [82, 9.45], [95, 13.5], [100, 15.12]]
export function fairPrice(points: number) {
  if (points <= CURVE[0][0]) return CURVE[0][1]
  for (let i = 1; i < CURVE.length; i++) {
    const [x1, y1] = CURVE[i], [x0, y0] = CURVE[i - 1]
    if (points <= x1) return y0 + ((points - x0) / (x1 - x0)) * (y1 - y0)
  }
  return CURVE[CURVE.length - 1][1]
}

export const cr = (n: number, digits?: number) =>
  '₹' + (digits === undefined ? String(Math.round(n * 100) / 100) : n.toFixed(digits))

export function nextBid(ev: AuctionEvent) {
  const lot = ev.lot
  if (!lot) return 0
  const last = lot.bids[lot.bids.length - 1]
  return last ? last.amount + increment(last.amount) : ev.rules.base[playerOf(ev, lot.playerId).tier]
}

export const playerOf = (ev: AuctionEvent, id: string) => ev.players.find((p) => p.id === id)!
export const teamOf = (ev: AuctionEvent, id: string) => ev.teams.find((t) => t.id === id)!

export interface TeamStats {
  id: string; squad: Player[]; roles: Record<Role, number>; aStar: number; a: number
  spent: number; purse: number; slots: number; points: number; fair: number
}
export function statsOf(ev: AuctionEvent, teamId: string): TeamStats {
  const squad = ev.players.filter((p) => p.soldTo === teamId)
  const roles = { BAT: 0, WK: 0, AR: 0, FST: 0, SPN: 0 }
  let spent = 0, points = 0, fair = 0, aStar = 0, a = 0
  for (const p of squad) {
    roles[p.role]++; spent += p.price!; points += p.points; fair += fairPrice(p.points)
    if (p.tier === 'A*') aStar++
    if (p.tier === 'A') a++
  }
  return { id: teamId, squad, roles, aStar, a, spent, points, fair, purse: ev.rules.purse - spent, slots: ev.rules.squad - squad.length }
}

export interface Plan { cost: number; picks: Record<string, number> }
export type Stock = Record<string, number>
export const stockOf = (players: Player[]): Stock => {
  const stock: Stock = {}
  for (const p of players) stock[p.role + p.tier] = (stock[p.role + p.tier] ?? 0) + 1
  return stock
}

/** Cheapest legal way to fill a squad from `stock` at base prices, or null when there is none.
 *  Relies on base prices falling from A* to D, which the rules validator enforces. */
export function cheapestPlan(rules: Rules, roles: Record<Role, number>, aStar: number, a: number, stock: Stock): Plan | null {
  const need = rules.squad - ROLES.reduce((n, r) => n + roles[r], 0)
  if (need < 0) return null
  type Node = { cost: number; prev: Node | null; role?: Role; use?: number[] }
  // state: slots filled, A* used, A used
  let state = new Map<number, Node>([[0, { cost: 0, prev: null }]])
  const key = (n: number, s: number, x: number) => n * 10000 + s * 100 + x
  for (const role of ROLES) {
    const lo = Math.max(0, rules.roleMin[role] - roles[role]), hi = Math.min(need, rules.roleMax[role] - roles[role])
    const have = (['D', 'C', 'B', 'A', 'A*'] as const).map((t) => stock[role + t] ?? 0)
    const options: { c: number; use: number[]; cost: number }[] = []
    for (let c = lo; c <= hi; c++) {
      const use = [0, 0, 0, 0, 0]
      let left = c
      for (let i = 0; i < 3; i++) { use[i] = Math.min(left, have[i]); left -= use[i] }
      // Capped tiers are only worth using once B, C and D run out; try every split between them.
      for (let s = 0; s <= left; s++) {
        if (s > have[4] || left - s > have[3]) continue
        const u = [use[0], use[1], use[2], left - s, s]
        options.push({ c, use: u, cost: u[0] * rules.base.D + u[1] * rules.base.C + u[2] * rules.base.B + u[3] * rules.base.A + u[4] * rules.base['A*'] })
      }
    }
    const next = new Map<number, Node>()
    for (const [k, node] of state) {
      const n = Math.floor(k / 10000), s = Math.floor(k / 100) % 100, x = k % 100
      for (const o of options) {
        if (n + o.c > need || s + o.use[4] + aStar > rules.capAStar || x + o.use[3] + a > rules.capA) continue
        const nk = key(n + o.c, s + o.use[4], x + o.use[3]), cost = node.cost + o.cost, old = next.get(nk)
        if (!old || cost < old.cost) next.set(nk, { cost, prev: node, role, use: o.use })
      }
    }
    state = next
  }
  let best: Node | null = null
  for (const [k, node] of state) if (Math.floor(k / 10000) === need && (!best || node.cost < best.cost)) best = node
  if (!best) return null
  const picks: Record<string, number> = {}
  for (let node: Node | null = best; node?.role; node = node.prev) (['D', 'C', 'B', 'A', 'A*'] as const).forEach((t, i) => { if (node!.use![i]) picks[node!.role + t] = node!.use![i] })
  return { cost: best.cost, picks }
}
export const cheapestFinish = (rules: Rules, roles: Record<Role, number>, aStar: number, a: number, available: Player[]) =>
  cheapestPlan(rules, roles, aStar, a, stockOf(available))?.cost ?? null

export const openPlayers = (ev: AuctionEvent) => ev.players.filter((p) => p.status !== 'sold')

/** What a team must hold back after winning `player`: an amount, or the reason it may not win. */
export type Reserve = (ev: AuctionEvent, teamId: string, player: Player) => number | 'Needed by others' | 'Needs other roles'

/** Single-team check plus role minimums. The server swaps in the full check across all teams. */
export const quickReserve: Reserve = (ev, teamId, player) => {
  const s = statsOf(ev, teamId), r = ev.rules
  const rest = openPlayers(ev).filter((p) => p.id !== player.id)
  const owed = ev.teams.reduce((n, t) => n + (t.id === teamId ? 0 : Math.max(0, r.roleMin[player.role] - statsOf(ev, t.id).roles[player.role])), 0)
  if (rest.filter((p) => p.role === player.role).length < owed) return 'Needed by others'
  return cheapestFinish(r, { ...s.roles, [player.role]: s.roles[player.role] + 1 }, s.aStar + (player.tier === 'A*' ? 1 : 0), s.a + (player.tier === 'A' ? 1 : 0), rest) ?? 'Needs other roles'
}

/** Highest amount a team may pay for this player. Worked out once, when the player comes up. */
export function limitFor(ev: AuctionEvent, teamId: string, player: Player, reserve: Reserve = quickReserve): Limit {
  const s = statsOf(ev, teamId), r = ev.rules
  if (s.slots <= 0) return { max: 0, block: 'Squad full' }
  if (s.roles[player.role] >= r.roleMax[player.role]) return { max: 0, block: `${ROLE_NAMES[ev.skin][player.role]} full` }
  if (player.tier === 'A*' && s.aStar >= r.capAStar) return { max: 0, block: 'A* limit' }
  if (player.tier === 'A' && s.a >= r.capA) return { max: 0, block: 'A limit' }
  if (s.purse < r.base[player.tier]) return { max: s.purse, block: 'Purse' }
  const hold = reserve(ev, teamId, player)
  if (typeof hold === 'string') return { max: 0, block: hold }
  const max = s.purse - hold
  return max < r.base[player.tier] ? { max: Math.max(0, max), block: 'Purse' } : { max, block: null }
}

/** Reason a team cannot pay this amount for the player on sale, or null when it can. */
export function bidBlock(ev: AuctionEvent, teamId: string, amount = nextBid(ev)): string | null {
  const limit = ev.lot!.limits[teamId]
  return limit.block ?? (amount > limit.max ? 'Over limit' : null)
}
/** The highest sealed offer, or every team tied on it. "No bid" does not count. */
export const topOffers = (lot: Lot) => (lot.results ?? []).filter((o, _, all) => o.amount > 0 && o.amount === all[0].amount)
/** Teams that can still answer a sealed bid. */
export const canOffer = (ev: AuctionEvent) => ev.teams.filter((t) => !ev.lot!.limits[t.id].block && (!ev.lot!.among || ev.lot!.among.includes(t.id))).map((t) => t.id)

/** The reveal opens one amount at a time, lowest first, on every screen together. */
export const REVEAL_STEP = 1100
export function revealed(lot: Lot, now: number) {
  const all = lot.results ?? [], n = lot.phase !== 'revealed' ? all.length : Math.min(all.length, Math.floor((now - lot.revealedAt!) / REVEAL_STEP))
  return { shown: n, done: n >= all.length }
}

export interface Score { team: string; strength: number; coverage: number; depth: number; value: number; purse: number; pitch: number; total: number; stats: TeamStats }
export function scoreboard(ev: AuctionEvent): Score[] {
  const all = ev.teams.map((t) => statsOf(ev, t.id))
  const top = Math.max(1, ...all.map((s) => s.points))
  return all.map((s, i): Score => {
    const missing = ROLES.reduce((n, r) => n + Math.max(0, ev.rules.roleMin[r] - s.roles[r]), 0)
    const strength = (s.points / top) * 35
    const coverage = Math.max(0, 15 - 4 * missing)
    const depth = ROLES.filter((r) => s.squad.some((p) => p.role === r && (p.tier === 'A*' || p.tier === 'A' || p.tier === 'B'))).length
    const value = s.squad.length ? Math.min(15, Math.max(0, 7.5 + 0.5 * (s.fair - s.spent))) : 0
    const purse = s.purse >= 5 && s.purse <= 15 ? 10 : s.purse >= 2 && s.purse <= 25 ? 6 : 3
    const pitch = ev.teams[i].pitch?.reduce((x, y) => x + y, 0) ?? 0
    return { team: s.id, strength, coverage, depth, value, purse, pitch, total: strength + coverage + depth + value + purse + pitch, stats: s }
  }).sort((x, y) => y.total - x.total || y.stats.points - x.stats.points || y.value - x.value || y.pitch - x.pitch)
}

/** Time left on the current player, frozen while the clock is held. */
export function lotClock(ev: AuctionEvent, now: number) {
  const left = !ev.lot ? 0 : ev.status === 'live' ? Math.max(0, ev.lot.deadline - now) : ev.heldMs
  return { left, share: ev.lot ? Math.min(1, left / ev.lot.window) : 0 }
}
export const clockText = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
export const minutes = (secs: number) => `${Math.round((secs / 60) * 10) / 10} min`

export const toCome = (ev: AuctionEvent) => ev.numbers ? ev.numbers.left.length : ev.players.filter((p) => p.status === 'pool' && p.id !== ev.lot?.playerId).length
/** Hours the auction would take if every place in every squad used its full time. */
export function longest(ev: AuctionEvent) {
  const total = ev.players.reduce((n, p) => n + ev.rules.clock[categoryOf(p)], 0) / Math.max(1, ev.players.length)
  return (total * ev.teams.length * ev.rules.squad) / 3600
}

export interface Alert { text: string; team?: string }
/** Things worth saying out loud: a role running short, or a team running out of money. */
export function alertsFor(ev: AuctionEvent): Alert[] {
  if (ev.status === 'setup' || ev.status === 'complete') return []
  const out: Alert[] = [], all = ev.teams.map((t) => statsOf(ev, t.id)), open = openPlayers(ev)
  for (const r of ROLES) {
    const owed = all.reduce((n, s) => n + Math.max(0, ev.rules.roleMin[r] - s.roles[r]), 0), left = open.filter((p) => p.role === r).length
    if (owed > 0 && left - owed <= 2) out.push({ text: `Only ${left} ${ROLE_NAMES[ev.skin][r].toLowerCase()} left, teams still need ${owed}` })
  }
  for (const s of all) if (s.slots > 0 && s.purse / s.slots < 2.5) out.push({ team: s.id, text: `${cr(s.purse)} Cr for ${s.slots} more players` })
  return out
}
export const isOnline = (ev: AuctionEvent, teamId: string) => !!ev.practice || ev.online.includes(teamId)
/** The file name of a player's photo in public/players. scripts/photos.py names them the same way. */
export const photoName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
