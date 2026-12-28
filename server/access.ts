import { ROLES, TIERS, type AuctionEvent, type Rules, type User } from '../src/engine/types.ts'
import { TIER_POINTS } from '../src/engine/rules.ts'
import { TEAM_COLORS } from '../src/engine/seed.ts'
import type { Command } from '../src/engine/reducer.ts'

export type Request = Exclude<Command, { type: 'tick' | 'online' | 'createEvent' }> | { type: 'newEvent'; name: string; date: string; skin: AuctionEvent['skin']; simulate: boolean } | { type: 'startPractice' } | { type: 'endPractice' }
export class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why) }

const OPERATOR = new Set(['start', 'next', 'pause', 'resume', 'hammer', 'undo', 'accelerate', 'bid', 'timeout', 'endTimeout'])
const OPERATOR_SETTINGS = new Set(['fast', 'autoNext', 'screen'])

/** Who may send what. Anything not listed is refused. */
export function authorise(user: User | null, c: Request) {
  if (!user?.active) refuse('Sign in to do that')
  if (user!.role === 'Admin') return
  if (user!.role === 'Auctioneer' && (OPERATOR.has(c.type) || (c.type === 'set' && Object.keys(c.patch).every((k) => OPERATOR_SETTINGS.has(k))))) return
  if (user!.role === 'Team' && 'team' in c && c.team === user!.team) {
    if (c.type === 'shortlist') return
    if (c.type === 'bid' || c.type === 'timeout' || c.type === 'nominate') return user!.canBid ? undefined : refuse('Only the bidder can do that')
  }
  refuse('Not allowed for your role')
}

type Bag = Record<string, unknown>
const bag = (v: unknown): Bag => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Bag) : refuse('Bad request'))
export const text = (v: unknown, max: number, label = 'Text') => { const s = typeof v === 'string' ? v.trim() : ''; return s && s.length <= max ? s : refuse(`${label} is missing or too long`) }
const whole = (v: unknown, min: number, max: number, label = 'Number') => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : refuse(`${label} must be ${min} to ${max}`))
const flag = (v: unknown) => (typeof v === 'boolean' ? v : refuse('Bad request'))
const one = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : refuse('Bad request'))
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : refuse('Date is not valid'))
const SKINS = ['cricket', 'business'] as const

const RULE_RANGES: Partial<Record<keyof Rules, [number, number]>> = {
  purse: [15, 999], squad: [1, 20], capAStar: [0, 15], capA: [0, 15], openSecs: [3, 60], resetSecs: [3, 60], lateSecs: [2, 60], lateAfter: [1, 50],
  fastOpenSecs: [2, 60], fastResetSecs: [2, 60], timeouts: [0, 5], timeoutSecs: [10, 300], nominations: [0, 10], planMinutes: [10, 600],
}
function rulesPatch(raw: Bag, current: Rules): Partial<Rules> {
  const out: Bag = {}
  for (const [k, v] of Object.entries(raw)) {
    const range = Object.hasOwn(RULE_RANGES, k) ? RULE_RANGES[k as keyof Rules] : undefined
    if (range) out[k] = whole(v, range[0], range[1])
    else if (k === 'roleMin' || k === 'roleMax') out[k] = Object.fromEntries(ROLES.map((r) => [r, whole(bag(v)[r], 0, 20)]))
    else if (k === 'base') out[k] = Object.fromEntries(TIERS.map((t) => [t, whole(bag(v)[t], 1, 50, 'Base price')]))
    else refuse('Bad request')
  }
  const next = { ...current, ...out } as Rules
  const total = (m: Rules['roleMin']) => ROLES.reduce((n, r) => n + m[r], 0)
  if (ROLES.some((r) => next.roleMin[r] > next.roleMax[r])) refuse('A role minimum is above its maximum')
  if (total(next.roleMin) > next.squad) refuse('Role minimums add up to more than the squad')
  if (total(next.roleMax) < next.squad) refuse('Role maximums add up to less than the squad')
  if (TIERS.some((t, i) => i > 0 && next.base[t] > next.base[TIERS[i - 1]])) refuse('Base prices must fall from A* to D')
  return out as Partial<Rules>
}

/** Rebuild a request from untrusted input, keeping only known fields. */
export function parse(input: unknown, ev: AuctionEvent): Request {
  const c = bag(input)
  const team = () => (ev.teams.some((t) => t.id === c.team) ? (c.team as string) : refuse('Unknown team'))
  const player = (v: unknown) => (ev.players.some((p) => p.id === v) ? (v as string) : refuse('Unknown player'))
  switch (c.type) {
    case 'start': case 'next': case 'pause': case 'resume': case 'accelerate': case 'endTimeout': case 'startPractice': case 'endPractice': return { type: c.type }
    case 'hammer': case 'undo': return { type: c.type, seen: text(c.seen, 120) }
    case 'bid': return typeof c.amount === 'number' && c.amount > 0 && c.amount <= 999 ? { type: 'bid', team: team(), amount: c.amount } : refuse('Bad request')
    case 'timeout': return { type: 'timeout', team: team() }
    case 'nominate': case 'shortlist': return { type: c.type, team: team(), player: player(c.player) }
    case 'set': {
      const patch: Bag = {}
      for (const [k, v] of Object.entries(bag(c.patch))) {
        if (k === 'fast' || k === 'autoNext' || k === 'simulate') patch[k] = flag(v)
        else if (k === 'screen') patch[k] = one(v, ['auction', 'leaderboard'])
        else if (k === 'name') patch[k] = text(v, 60, 'Name')
        else if (k === 'date') patch[k] = day(v)
        else if (k === 'skin') patch[k] = one(v, SKINS)
        else refuse('Bad request')
      }
      return { type: 'set', patch }
    }
    case 'rules': return { type: 'rules', patch: rulesPatch(bag(c.patch), ev.rules) }
    case 'team': {
      const id = ev.teams.some((t) => t.id === c.id) ? (c.id as string) : refuse('Unknown team'), patch: Bag = {}
      for (const [k, v] of Object.entries(bag(c.patch))) {
        if (k === 'name') patch[k] = text(v, 18, 'Name')
        else if (k === 'owner') patch[k] = text(v, 40, 'Owner')
        else if (k === 'code') {
          const code = typeof v === 'string' && /^[A-Z0-9]{2,3}$/.test(v) ? v : refuse('Code must be 2 or 3 letters')
          patch[k] = ev.teams.some((t) => t.id !== id && t.code === code) ? refuse('That code is taken') : code
        } else if (k === 'color') patch[k] = ev.teams.some((t) => t.id !== id && t.color === v) ? refuse('That colour is taken') : one(v, TEAM_COLORS)
        else if (k === 'timeoutsUsed') patch[k] = whole(v, 0, 5)
        else if (k === 'pitch') patch[k] = Array.isArray(v) && v.length === 4 ? v.map((m) => whole(m, 0, 5, 'Mark')) : refuse('Bad request')
        else refuse('Bad request')
      }
      return { type: 'team', id, patch }
    }
    case 'savePlayer': {
      const p = bag(c.player), tier = one(p.tier, TIERS), [lo, hi] = TIER_POINTS[tier]
      const old = p.id === undefined || p.id === '' ? undefined : ev.players.find((x) => x.id === player(p.id))
      return { type: 'savePlayer', player: { id: old?.id ?? '', status: old?.status ?? 'pool', name: text(p.name, 32, 'Name'), role: one(p.role, ROLES), tier, points: whole(p.points, lo, hi, 'Points') } }
    }
    case 'removePlayer': return { type: 'removePlayer', id: player(c.id) }
    case 'openEvent': return { type: 'openEvent', id: text(c.id, 60) }
    case 'newEvent': return { type: 'newEvent', name: text(c.name, 60, 'Name'), date: day(c.date), skin: one(c.skin, SKINS), simulate: flag(c.simulate) }
    default: return refuse('Bad request')
  }
}

/** The part of an event this person may see. Unchanged parts keep their identity, so only changes are sent. */
export function viewer() {
  const memo = new Map<string, { from: unknown; out: unknown }>()
  const keep = <T, U>(key: string, from: T, make: (v: T) => U): U => {
    const hit = memo.get(key)
    if (hit?.from === from) return hit.out as U
    const out = make(from); memo.set(key, { from, out }); return out
  }
  return (ev: AuctionEvent, user: User | null): AuctionEvent => {
    if (user?.role === 'Admin') return ev
    const who = `${ev.id}:${user?.role ?? 'public'}:${user?.team ?? ''}`
    const teams = keep(who + ':teams', ev.teams, (all) => all.map((t) => ({ ...t, shortlist: user?.team === t.id ? t.shortlist : [], nominations: user?.role === 'Auctioneer' || user?.team === t.id ? t.nominations : [] })))
    const log = user?.role === 'Auctioneer' ? ev.log : keep(who + ':log', ev.log, (all) => (user ? all.filter((l) => l.kind !== 'blocked' || l.team === user.team).slice(0, 40) : []))
    return { ...ev, teams, log }
  }
}
