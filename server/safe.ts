import highsLoader from 'highs'
import { ROLES, TIERS, type AuctionEvent, type Player } from '../src/engine/types.ts'
import { cheapestPlan, openPlayers, quickReserve, statsOf, stockOf, type Reserve, type Stock } from '../src/engine/rules.ts'

type Solver = Awaited<ReturnType<typeof highsLoader>>
let solver: Solver = await highsLoader()
export const usage = { shortcut: 0, solved: 0, failed: 0, slowest: 0 }

interface Need { id: string; roles: Record<(typeof ROLES)[number], number>; aStar: number; a: number; purse: number; slots: number }
const needsOf = (ev: AuctionEvent): Need[] => ev.teams.map((t) => { const s = statsOf(ev, t.id); return { id: t.id, roles: s.roles, aStar: s.aStar, a: s.a, purse: s.purse, slots: s.slots } })

/** Hand each team its cheapest finish in turn. Success proves everyone can finish; failure proves nothing. */
function handOut(ev: AuctionEvent, needs: Need[], stock: Stock): boolean {
  const left = { ...stock }
  for (const n of needs) {
    if (!n.slots) continue
    const plan = cheapestPlan(ev.rules, n.roles, n.aStar, n.a, left)
    if (!plan || plan.cost > n.purse) return false
    for (const k in plan.picks) left[k] -= plan.picks[k]
  }
  return true
}

/** Exact answer: least cost for `focus` to finish while every other team can also finish within its purse. */
export function solve(ev: AuctionEvent, needs: Need[], stock: Stock, focus: string | null): number | null {
  const { rules } = ev, open = needs.filter((n) => n.slots > 0)
  // A full squad cannot fix a missing role any more.
  if (needs.some((n) => n.slots < 0 || (n.slots === 0 && ROLES.some((r) => n.roles[r] < rules.roleMin[r])))) return null
  if (!open.length) return 0
  const kinds = ROLES.flatMap((role, r) => TIERS.map((tier, k) => ({ role, tier, r, k, n: stock[role + tier] ?? 0 }))).filter((c) => c.n > 0)
  const name = (t: number, c: { r: number; k: number }) => `x${t}_${c.r}_${c.k}`
  const sum = (t: number, f: (c: (typeof kinds)[number]) => number) => kinds.filter((c) => f(c)).map((c) => `${f(c)} ${name(t, c)}`).join(' + ')
  const rows: string[] = []
  // An empty left side means zero, so only a requirement above zero can fail.
  let impossible = false
  const row = (left: string, op: '>=' | '<=' | '=', right: number) => {
    if (left) rows.push(` r${rows.length}: ${left} ${op} ${right}`)
    else if (op === '<=' ? right < 0 : right > 0) impossible = true
  }
  open.forEach((n, t) => {
    row(sum(t, () => 1), '=', n.slots)
    for (const role of ROLES) {
      const left = sum(t, (c) => (c.role === role ? 1 : 0))
      if (rules.roleMin[role] > n.roles[role]) row(left, '>=', rules.roleMin[role] - n.roles[role])
      row(left, '<=', rules.roleMax[role] - n.roles[role])
    }
    row(sum(t, (c) => (c.tier === 'A*' ? 1 : 0)), '<=', rules.capAStar - n.aStar)
    row(sum(t, (c) => (c.tier === 'A' ? 1 : 0)), '<=', rules.capA - n.a)
    // The focus team's spend is what is being minimised, so its purse is compared afterwards.
    if (n.id !== focus) row(sum(t, (c) => rules.base[c.tier]), '<=', n.purse)
  })
  for (const c of kinds) row(open.map((_, t) => `1 ${name(t, c)}`).join(' + '), '<=', c.n)
  if (impossible) return null
  const f = open.findIndex((n) => n.id === focus)
  const goal = f < 0 ? `0 ${name(0, kinds[0])}` : sum(f, (c) => rules.base[c.tier])
  const vars = open.flatMap((_, t) => kinds.map((c) => name(t, c)))
  const text = `Minimize\n obj: ${goal}\nSubject To\n${rows.join('\n')}\nBounds\n${vars.map((v) => ` 0 <= ${v} <= ${rules.squad}`).join('\n')}\nGeneral\n ${vars.join('\n ')}\nEnd\n`
  const started = performance.now()
  const result = solver.solve(text, { output_flag: false, mip_rel_gap: 0 } as never)
  usage.solved++; usage.slowest = Math.max(usage.slowest, performance.now() - started)
  if (result.Status === 'Infeasible') return null
  if (result.Status !== 'Optimal') throw new Error(`solver: ${result.Status}`)
  return Math.round(result.ObjectiveValue * 100) / 100
}

/** After a solver crash the WASM instance is unusable, so replace it. */
async function renew() { solver = await highsLoader() }

export const fullReserve: Reserve = (ev, teamId, player) => {
  const stock = stockOf(openPlayers(ev).filter((p) => p.id !== player.id))
  const needs = needsOf(ev).map((n) => n.id !== teamId ? n : {
    ...n, slots: n.slots - 1, roles: { ...n.roles, [player.role]: n.roles[player.role] + 1 }, aStar: n.aStar + (player.tier === 'A*' ? 1 : 0), a: n.a + (player.tier === 'A' ? 1 : 0),
  })
  const mine = needs.find((n) => n.id === teamId)!
  const alone = cheapestPlan(ev.rules, mine.roles, mine.aStar, mine.a, stock)
  if (!alone) return 'Needs other roles'
  // If the others can finish with this team's cheapest picks removed, its own cheapest is the exact answer.
  const rest = { ...stock }
  for (const k in alone.picks) rest[k] -= alone.picks[k]
  const others = needs.filter((n) => n.id !== teamId)
  const orders = [[...others].sort((a, b) => a.purse / (a.slots || 1) - b.purse / (b.slots || 1)), [...others].sort((a, b) => b.slots - a.slots)]
  if (orders.some((o) => handOut(ev, o, rest))) { usage.shortcut++; return alone.cost }
  try { return solve(ev, needs, stock, teamId) ?? 'Needed by others' } catch (e) {
    usage.failed++
    console.error('Safe-purse solver failed, using the single-team check:', (e as Error).message)
    void renew()
    return quickReserve(ev, teamId, player)
  }
}

/** Can every team still finish a legal squad within its purse? */
export function canAllFinish(ev: AuctionEvent, players: Player[] = openPlayers(ev)): boolean {
  const needs = needsOf(ev), stock = stockOf(players)
  if (handOut(ev, [...needs].sort((a, b) => a.purse / (a.slots || 1) - b.purse / (b.slots || 1)), stock)) return true
  return solve(ev, needs, stock, null) !== null
}
