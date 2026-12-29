import { ROLES, TIERS, type AuctionEvent, type Player, type Rules, type Team } from './types.ts'
import { CRICKETERS, DROPPED } from './cricketers.ts'
import { TIER_POINTS } from './rules.ts'

export const DEFAULT_RULES: Rules = {
  purse: 100, squad: 15,
  roleMin: { BAT: 4, WK: 1, AR: 2, FST: 3, SPN: 2 }, roleMax: { BAT: 6, WK: 2, AR: 4, FST: 5, SPN: 3 },
  capAStar: 3, capA: 5, base: { 'A*': 10, A: 7, B: 4, C: 2, D: 1 },
  clock: { MQ: 360, BAT: 300, WK: 300, AR: 300, FST: 240, SPN: 240 }, sealedSecs: 180,
  breaks: true, breakCount: 2, breakSecs: 120, fillSquads: true,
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
export const makeTeams = (): Team[] => TEAM_SEED.map(([code, name], i) => ({ id: code, code, name, owner: 'To be confirmed', color: TEAM_COLORS[i], breaksUsed: 0, pitch: null }))
const chance = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
/** Give every player a random number across all categories, so a number says nothing about who it is. */
export function numbered(players: Player[], rand: () => number = chance): Player[] {
  const nos = shuffle(players.map((_, i) => i + 1), rand)
  return players.map((p, i) => ({ ...p, no: nos[i] }))
}
export function makeEvent(id: string, name: string, date: string, skin: AuctionEvent['skin'] = 'cricket', from?: AuctionEvent): AuctionEvent {
  return {
    id, name, date, skin, status: 'setup', rules: structuredClone(from?.rules ?? DEFAULT_RULES),
    teams: from ? from.teams.map((t) => ({ ...t, breaksUsed: 0, pitch: null })) : makeTeams(), players: numbered(skin === 'cricket' ? makeCricketers() : makePlayers()),
    lot: null, screen: 'auction', heldMs: 0, playedMs: 0, lotsPlayed: 0, log: [], seq: 0, online: [],
  }
}
/** A fresh copy to try things on: same teams, players and settings, nothing sold, and different numbers so the real ones stay secret. */
export const practiceOf = (ev: AuctionEvent, id: string): AuctionEvent => ({
  ...makeEvent(id, 'Practice', ev.date, ev.skin, ev), practice: ev.id,
  players: numbered(ev.players.map(({ id, name, role, tier, points }) => ({ id, name, role, tier, points, status: 'pool' as const }))),
})
/** An event that has not started and still holds the untouched first pool gets the one where everyone has a photo. */
function withPhotos(ev: AuctionEvent): AuctionEvent {
  if (ev.status !== 'setup' || ev.skin !== 'cricket') return ev
  const fresh = makeCricketers(), now = new Set(fresh.map((p) => p.name)), has = new Set(ev.players.map((p) => p.name))
  const first = ev.players.length === fresh.length && DROPPED.every((n) => has.has(n)) && ev.players.every((p) => p.status === 'pool' && (now.has(p.name) || DROPPED.includes(p.name)))
  return first ? { ...ev, players: numbered(fresh) } : ev
}
/** Bring an event saved by an earlier version up to date. Teams, sales and any edited player list are kept. */
export const upgrade = (old: AuctionEvent): AuctionEvent => withPhotos(modern(old))
function modern(old: AuctionEvent): AuctionEvent {
  if (old.rules.clock) return old
  const was = old as unknown as { rules: Record<string, unknown>; teams: Record<string, unknown>[]; status: string }
  const kept = Object.fromEntries(Object.keys(DEFAULT_RULES).filter((k) => k in was.rules).map((k) => [k, was.rules[k]]))
  return {
    id: old.id, name: old.name, date: old.date, skin: old.skin, status: was.status === 'setup' || was.status === 'complete' ? was.status : 'paused',
    rules: { ...structuredClone(DEFAULT_RULES), ...kept, ...('timeouts' in was.rules && { breakCount: Math.max(1, Number(was.rules.timeouts)), breaks: Number(was.rules.timeouts) > 0 }) },
    teams: old.teams.map((t, i) => ({ id: t.id, code: t.code, name: t.name, owner: t.owner, color: t.color, pitch: t.pitch, breaksUsed: Number(was.teams[i].timeoutsUsed ?? 0) })),
    players: numbered(old.players), lot: null, screen: 'auction', heldMs: 0, playedMs: old.playedMs, lotsPlayed: old.lotsPlayed,
    log: old.log.filter((l) => ['sold', 'unsold', 'admin'].includes(l.kind)), seq: old.seq, online: [], ...(old.practice && { practice: old.practice }),
  }
}
