import { ROLES, TIERS, type AuctionEvent, type Player, type Rules, type Team } from './types.ts'
import { botBid, reduceEvent } from './reducer.ts'
import { CRICKETERS } from './cricketers.ts'
import { TIER_POINTS, quickReserve, type Reserve } from './rules.ts'

export const DEFAULT_RULES: Rules = {
  purse: 100, squad: 15,
  roleMin: { BAT: 4, WK: 1, AR: 2, FST: 3, SPN: 2 }, roleMax: { BAT: 6, WK: 2, AR: 4, FST: 5, SPN: 3 },
  capAStar: 3, capA: 5, base: { 'A*': 10, A: 7, B: 4, C: 2, D: 1 },
  openSecs: 10, resetSecs: 8, lateSecs: 5, lateAfter: 6, fastOpenSecs: 6, fastResetSecs: 5,
  timeouts: 2, timeoutSecs: 30, nominations: 3, planMinutes: 110,
}
export const TEAM_COLORS = ['#2A6FDB', '#E0661A', '#0B9C8C', '#B98A00', '#D1478F', '#2F8F3A', '#6A4BC4', '#C93430']
const TEAM_SEED: [string, string][] = [
  ['MUM', 'Mumbai Mariners'], ['HYD', 'Hyderabad Falcons'], ['LKO', 'Lucknow Lancers'], ['CHE', 'Chennai Cheetahs'],
  ['JAI', 'Jaipur Jaguars'], ['BLR', 'Bengaluru Blasters'], ['KOL', 'Kolkata Tigers'], ['DEL', 'Delhi Defenders'],
]
const FIRST = 'Aarit Bram Cato Darian Eshan Farid Gideon Hallam Ishir Joren Kiaan Lucan Mihir Nevan Osric Parth Quill Reyan Soren Tavish Umair Viraj Wystan Xander Yuvan Zubin Alder Bodhi Corin Dhruvan'.split(' ')
const LAST = 'Vardhane Kelsing Thackley Marovar Ollander Pellworth Raskaran Sunderby Tamhane Underhill Velloor Wrenfield Yarrowby Zaveri Ashcombe Belgrani Corvane Devrukh Elmsworth Fenwari Gorsevale Haldwani Inverlock Jadhwar Kesterby Lohagar Merrivale'.split(' ')
const POOL: Record<string, number[]> = { BAT: [5, 7, 11, 11, 11], WK: [1, 3, 4, 5, 5], AR: [4, 5, 8, 7, 8], FST: [4, 6, 10, 10, 10], SPN: [2, 3, 7, 7, 6] }

export function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function makePlayers(seed = 7): Player[] {
  const rand = rng(seed), out: Player[] = []
  let n = 0
  for (const role of ROLES) TIERS.forEach((tier, k) => {
    for (let i = 0; i < POOL[role][k]; i++, n++) {
      const [lo, hi] = TIER_POINTS[tier]
      out.push({ id: 'p' + (n + 1), name: `${FIRST[(n * 7) % 30]} ${LAST[(n * 5 + Math.floor(n / 27)) % 27]}`, role, tier, points: lo + Math.floor(rand() * (hi - lo + 1)), status: 'pool' })
    }
  })
  return shuffle(out, rand)
}
function shuffle<T>(out: T[], rand: () => number) {
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] }
  return out
}
/** The real player pool. Points step down through each tier in list order. */
export function makeCricketers(seed = 7): Player[] {
  const out: Player[] = []
  for (const role of ROLES) TIERS.forEach((tier, k) => {
    const names = CRICKETERS[role][k].split(', '), [lo, hi] = TIER_POINTS[tier]
    names.forEach((name, i) => out.push({ id: 'p' + (out.length + 1), name, role, tier, status: 'pool', points: names.length === 1 ? Math.round((lo + hi) / 2) : Math.round(hi - 1 - i * (hi - lo - 2) / (names.length - 1)) }))
  })
  return shuffle(out, rng(seed))
}
export const makeTeams = (): Team[] => TEAM_SEED.map(([code, name], i) => ({ id: code, code, name, owner: 'To be confirmed', color: TEAM_COLORS[i], timeoutsUsed: 0, nominations: [], shortlist: [], pitch: null }))
export function makeEvent(id: string, name: string, date: string, skin: AuctionEvent['skin'] = 'cricket', simulate = false): AuctionEvent {
  return {
    id, name, date, skin, status: 'setup', round: 'main', rules: structuredClone(DEFAULT_RULES), teams: makeTeams(), players: skin === 'cricket' ? makeCricketers() : makePlayers(),
    queue: [], lot: null, fast: false, autoNext: true, simulate, screen: 'auction', heldMs: 0, playedMs: 0, lotsPlayed: 0, log: [], seq: 0, online: [],
  }
}
/** A fresh copy to try things on: same teams, players and rules, with nothing sold. */
export function practiceOf(ev: AuctionEvent, id: string): AuctionEvent {
  return {
    ...makeEvent(id, 'Practice', ev.date, ev.skin), practice: ev.id, rules: structuredClone(ev.rules),
    teams: ev.teams.map((t) => ({ ...t, timeoutsUsed: 0, nominations: [], shortlist: [], pitch: null })),
    players: ev.players.map(({ id, name, role, tier, points }) => ({ id, name, role, tier, points, status: 'pool' })),
  }
}
/** Play `lots` lots on a simulated clock that ends at `now`. */
export function fastForward(ev: AuctionEvent, lots: number, now: number, seed = 11, reserve: Reserve = quickReserve): AuctionEvent {
  const rand = rng(seed)
  let t = now - lots * 27000
  ev = reduceEvent(ev, { type: 'start' }, t, reserve)
  while (ev.lotsPlayed < lots && ev.lot) {
    for (let bid = botBid(ev, rand, () => false); bid; bid = botBid(ev, rand, () => false)) { t += 1500 + rand() * 2500; ev = reduceEvent(ev, bid, t, reserve) }
    t += 8000
    ev = reduceEvent(ev, { type: 'hammer' }, t, reserve)
    if (ev.lotsPlayed < lots) { t += 4000; ev = reduceEvent(ev, { type: 'next' }, t, reserve) }
  }
  return ev
}
