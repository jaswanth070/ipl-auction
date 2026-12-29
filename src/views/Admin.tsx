import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { CalendarDays, Check, Copy, Download, ExternalLink, Gavel, Keyboard, LayoutGrid, Link2, ListChecks, ListOrdered, Lock, MonitorPlay, Pencil, Plus, Shield, Shuffle, SlidersHorizontal, Trash2, TriangleAlert, Trophy, UserRound, Users } from 'lucide-react'
import { CATEGORIES, ROLES, TIERS, type AuctionEvent, type Player, type Role, type Rules, type Tier, type User } from '../engine/types.ts'
import { CATEGORY_NAMES, ROLE_NAMES, ROLE_ONE, TIER_POINTS, clockText, cr, fairPrice, longest, scoreboard, statsOf, teamOf, toCome } from '../engine/rules.ts'
import { TEAM_COLORS } from '../engine/seed.ts'
import { api, notify, send, useEvent, useMeta, useNotice } from '../live.ts'
import { Chip, Face, Panel, RoleIcon, Switch, TierMark, TopBar, tint } from '../ui/common.tsx'
import { Leaderboard } from '../ui/tables.tsx'
import { PriceChart, SavingsChart } from '../ui/charts.tsx'

const NAV = [['overview', 'Overview', ListChecks], ['settings', 'Settings', SlidersHorizontal], ['players', 'Players', UserRound], ['teams', 'Teams', Shield], ['people', 'People', Users], ['results', 'Results', Trophy], ['events', 'Events', CalendarDays]] as const
const SCREENS = [['/console', 'Operator console', Keyboard], ['/auctioneer', 'Auctioneer', Gavel], ['/live', 'Public screen', MonitorPlay], ['/leaderboard', 'Leaderboard', ListOrdered], ['/practice', 'Practice', LayoutGrid]] as const

export function Admin() {
  const ev = useEvent()
  return (
    <div className="screen">
      <TopBar ev={ev} role="Admin" guide="admin" />
      <div className="admin">
        <nav>{NAV.map(([to, label, Icon]) => <NavLink key={to} to={'/admin/' + to} title={label}><Icon size={18} /><span>{label}</span></NavLink>)}<hr />{SCREENS.map(([to, label, Icon]) => <a key={to} href={to} target="_blank" title={label}><Icon size={18} /><span>{label}</span></a>)}</nav>
        <main>
          <Routes>
            <Route path="overview" element={<Overview ev={ev} />} />
            <Route path="settings" element={<SettingsPage ev={ev} key={ev.id} />} />
            <Route path="players" element={<PlayersPage ev={ev} />} />
            <Route path="teams" element={<TeamsPage ev={ev} />} />
            <Route path="people" element={<UsersPage ev={ev} />} />
            <Route path="results" element={<Results ev={ev} />} />
            <Route path="events" element={<Events />} />
            <Route path="*" element={<Navigate to="/admin/overview" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
const Page = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <div className="page"><header><h1>{title}</h1>{action}</header>{children}</div>

function save(name: string, lines: string[]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv' }))
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function exportScores(ev: AuctionEvent) {
  const head = 'Rank,Team,Strength,Coverage,Depth,Value,Purse,Pitch,Total,Points,Spent'
  const quote = (s: string) => `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`
  const rows = scoreboard(ev).map((s, i) => [i + 1, quote(teamOf(ev, s.team).name), ...[s.strength, s.coverage, s.depth, s.value, s.purse, s.pitch, s.total].map((n) => n.toFixed(2)), s.stats.points, s.stats.spent].join(','))
  save('scores.csv', [head, ...rows])
}

/** For printing slips or a reference sheet. Admin only: it shows who every number is. */
function exportNumbers(ev: AuctionEvent) {
  const quote = (s: string) => `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`
  const rows = [...ev.players].sort((a, b) => a.no! - b.no!).map((p) => [p.no, quote(p.name), ROLE_ONE[ev.skin][p.role], p.tier, p.points, ev.rules.base[p.tier]].join(','))
  save('player-numbers.csv', ['Number,Player,Role,Tier,Points,Base price', ...rows])
}

function Overview({ ev }: { ev: AuctionEvent }) {
  const { users } = useMeta(), ready = users.filter((u) => u.active && u.joined), operators = ready.filter((u) => u.role === 'Operator').length
  const without = ev.teams.filter((t) => !ready.some((u) => u.team === t.id && u.canBid)), short = ROLES.filter((r) => ev.players.filter((p) => p.role === r).length < ev.rules.roleMin[r] * ev.teams.length)
  const places = ev.teams.length * ev.rules.squad, sold = ev.players.filter((p) => p.status === 'sold'), hours = longest(ev), average = ev.lotsPlayed ? ev.playedMs / ev.lotsPlayed : 0
  const checks: [boolean, string, string][] = [
    [operators > 0, operators ? `${operators} console operator${operators > 1 ? 's' : ''} ready` : 'Add a console operator. Nobody else runs the auction', '/admin/people'],
    [ready.some((u) => u.role === 'Auctioneer'), ready.some((u) => u.role === 'Auctioneer') ? 'Auctioneer ready' : 'Add the auctioneer', '/admin/people'],
    [!without.length, without.length ? `No bidder yet for ${without.map((t) => t.name).join(', ')}` : 'Every team has someone who can send sealed bids', '/admin/people'],
    [!short.length && ev.players.length >= places, short.length ? `Not enough ${short.map((r) => ROLE_NAMES[ev.skin][r].toLowerCase()).join(' or ')}` : ev.players.length < places ? `${places} players are needed and there are ${ev.players.length}` : `${ev.players.length} players for ${places} places`, '/admin/players'],
  ]
  return (
    <Page title={ev.name}>
      <dl className="kpis"><div><dt>Sold</dt><dd>{sold.length}<small>of {places}</small></dd></div><div><dt>Still to come</dt><dd>{toCome(ev)}</dd></div><div><dt>Money spent</dt><dd>{cr(Math.round(sold.reduce((n, p) => n + p.price!, 0)))}<small>Cr</small></dd></div><div><dt>Average time per player</dt><dd>{average ? clockText(average) : '–'}</dd></div></dl>
      <div className="two">
        <Panel title={ev.status === 'setup' ? 'Before you start' : 'Checklist'}><ul className="checks">{checks.map(([ok, text, to]) => <li key={text} data-ok={ok}>{ok ? <Check size={18} /> : <TriangleAlert size={18} />}<span>{text}</span>{!ok && <Link to={to}>Fix</Link>}</li>)}
          <li data-ok={hours <= 5}>{hours <= 5 ? <Check size={18} /> : <TriangleAlert size={18} />}<span>If every player used the full time, filling all squads would take {hours.toFixed(1)} hours</span>{hours > 5 && <Link to="/admin/settings">Change</Link>}</li></ul></Panel>
        <Panel title="Latest activity">{ev.log.length ? <ol className="activity">{ev.log.slice(0, 40).map((l) => <li key={l.id}><time>{new Date(l.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}</time>{l.team && <Chip ev={ev} id={l.team} />}<span>{l.kind === 'unsold' ? `${l.text} unsold` : l.text}</span></li>)}</ol> : <p className="none">Nothing yet</p>}</Panel>
      </div>
    </Page>
  )
}

function Dialog({ title, open, onClose, onSubmit, children, submit = 'Save' }: { title: string; open: boolean; onClose: () => void; onSubmit: (f: FormData) => unknown; children: ReactNode; submit?: string }) {
  const ref = useRef<HTMLDialogElement | null>(null), [error, setError] = useState('')
  if (!open) return null
  const go = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); setError(''); try { await onSubmit(new FormData(e.currentTarget)); onClose() } catch (x) { setError((x as Error).message) } }
  return (
    <dialog ref={(el) => { ref.current = el; if (el && !el.open) el.showModal() }} onClose={onClose}>
      <form onSubmit={go}><h2>{title}</h2>{children}{error && <p className="formerror" role="alert">{error}</p>}<footer><button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button><button className="btn primary">{submit}</button></footer></form>
    </dialog>
  )
}
const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="field"><span>{label}</span>{children}</label>

function Events() {
  const { events } = useMeta(), active = useEvent(), [open, setOpen] = useState(false), nav = useNavigate()
  return (
    <Page title="Events" action={<button className="btn primary" onClick={() => setOpen(true)}><Plus />New event</button>}>
      <Panel><div className="scroll"><table>
        <thead><tr><th>Event</th><th>Date</th><th>Player names</th><th className="n">Teams</th><th className="n">Sold</th><th>Status</th><th></th></tr></thead>
        <tbody>{events.map((e) => <tr key={e.id} data-lead={e.id === active.id}>
          <td><b>{e.name}</b></td><td>{e.date}</td><td>{e.skin === 'cricket' ? 'Cricket' : 'Business talent'}</td><td className="n">{e.teams}</td><td className="n">{e.sold}</td><td>{e.status === 'setup' ? 'Not started' : e.status === 'complete' ? 'Complete' : 'In progress'}</td>
          <td className="n">{e.id === active.id ? <span className="count">On screen</span> : <button className="btn small" onClick={() => send({ type: 'openEvent', id: e.id })}>Open</button>}</td>
        </tr>)}</tbody>
      </table></div></Panel>
      <Dialog title="New event" submit="Create event" open={open} onClose={() => setOpen(false)} onSubmit={(f) => {
        send({ type: 'newEvent', name: String(f.get('name')), date: String(f.get('date')), skin: f.get('skin') as AuctionEvent['skin'], copy: f.get('copy') === 'yes' })
        nav('/admin/settings')
      }}>
        <Field label="Name"><input name="name" required maxLength={60} autoFocus /></Field>
        <Field label="Date"><input name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
        <Field label="Player names"><select name="skin"><option value="cricket">Cricket</option><option value="business">Business talent</option></select></Field>
        <Field label="Start with"><select name="copy"><option value="no">Standard settings and teams</option><option value="yes">The settings and teams of {active.name}</option></select></Field>
      </Dialog>
    </Page>
  )
}

/** Minutes and seconds in one box: 4, 4.5 or 4:30 all work. */
function TimeField({ label, secs, onSave }: { label: string; secs: number; onSave: (n: number) => void }) {
  const { n: refused } = useNotice()
  return <label className="numfield"><span>{label}</span><span className="numbox"><input key={`${secs}:${refused}`} defaultValue={clockText(secs * 1000)} inputMode="numeric" aria-label={`${label}, minutes`}
    onBlur={(e) => { const m = /^(\d{1,2})(?::([0-5]?\d))?$/.exec(e.target.value.trim()), part = /^\d{1,2}\.\d+$/.test(e.target.value.trim()), n = m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : part ? Math.round(Number(e.target.value) * 60) : 0
      if (n >= 30 && n <= 3600) { if (n !== secs) onSave(n); else e.target.value = clockText(secs * 1000) } else { notify('Enter a time from 0:30 to 60:00'); e.target.value = clockText(secs * 1000) } }}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /><i>min</i></span></label>
}

function SettingsPage({ ev }: { ev: AuctionEvent }) {
  const locked = ev.status !== 'setup', { n: refused } = useNotice()
  const set = (patch: Partial<Rules>) => send({ type: 'rules', patch })
  const num = (label: string, value: number, on: (n: number) => void, o: { min?: number; max?: number; unit?: string; lock?: boolean } = {}) => (
    <label className="numfield"><span>{label}</span><span className="numbox"><input type="number" key={`${value}:${refused}`} defaultValue={value} min={o.min ?? 0} max={o.max ?? 999} disabled={o.lock && locked}
      onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (n === value) return; if (e.target.value !== '' && n >= (o.min ?? 0) && n <= (o.max ?? 999)) on(n); else e.target.value = String(value) }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />{o.unit && <i>{o.unit}</i>}</span></label>
  )
  const r = ev.rules, mins = ROLES.reduce((n, k) => n + r.roleMin[k], 0)
  const lock = locked && <span className="count"><Lock size={13} />Locked</span>
  return (
    <Page title={`Settings for ${ev.name}`}>
      <div className="rulegrid">
        <Panel title="Time for each player">
          {CATEGORIES.map((k) => <TimeField key={k} label={CATEGORY_NAMES[ev.skin][k]} secs={r.clock[k]} onSave={(n) => set({ clock: { ...r.clock, [k]: n } })} />)}
          <TimeField label="Sealed bid, any player" secs={r.sealedSecs} onSave={(sealedSecs) => set({ sealedSecs })} />
          <p className="hint">Marquee is every A* player. When time runs out the screens say so, and the auctioneer decides what happens.</p>
        </Panel>
        <Panel title="Time breaks">
          <Switch label="Teams can ask for a time break" on={r.breaks} onChange={(breaks) => set({ breaks })} />
          {r.breaks && <><TimeField label="Longest break" secs={r.breakSecs} onSave={(breakSecs) => set({ breakSecs })} />
            {num('Breaks for each team', r.breakCount, (breakCount) => set({ breakCount }), { min: 1, max: 10 })}</>}
        </Panel>
        <Panel title="At the end">
          <Switch label="Fill empty places at base price" on={r.fillSquads} onChange={(fillSquads) => set({ fillSquads })} />
        </Panel>
        <Panel title="Money and squad" extra={lock}>
          {num('Money for each team', r.purse, (purse) => set({ purse }), { min: 15, max: 999, unit: '₹ Cr', lock: true })}
          {num('Players in a squad', r.squad, (squad) => set({ squad }), { min: mins, max: Math.min(20, ROLES.reduce((n, k) => n + r.roleMax[k], 0)), lock: true })}
          {num('Most A* players', r.capAStar, (capAStar) => set({ capAStar }), { max: 15, lock: true })}
          {num('Most A players', r.capA, (capA) => set({ capA }), { max: 15, lock: true })}
        </Panel>
        <Panel title="Squad roles" extra={lock || <span className="count">{mins} required, {r.squad - mins} flexible</span>}>
          <table><thead><tr><th>Role</th><th className="n">Min</th><th className="n">Max</th></tr></thead><tbody>{ROLES.map((k) => <tr key={k}><td><span className="withicon"><RoleIcon role={k} />{ROLE_NAMES[ev.skin][k]}</span></td>
            <td className="n">{num('', r.roleMin[k], (n) => set({ roleMin: { ...r.roleMin, [k]: n } }), { max: Math.min(r.roleMax[k], r.roleMin[k] + r.squad - mins), lock: true })}</td>
            <td className="n">{num('', r.roleMax[k], (n) => set({ roleMax: { ...r.roleMax, [k]: n } }), { min: r.roleMin[k], max: r.squad, lock: true })}</td></tr>)}</tbody></table>
        </Panel>
        <Panel title="Tiers" extra={lock}>
          <table><thead><tr><th>Tier</th><th className="n">Base, ₹ Cr</th><th className="n">Points</th><th className="n">Players</th></tr></thead><tbody>{TIERS.map((t) => <tr key={t}><td><TierMark tier={t} /></td><td className="n">{num('', r.base[t], (n) => set({ base: { ...r.base, [t]: n } }), { min: 1, max: 50, lock: true })}</td><td className="n">{TIER_POINTS[t].join('–')}</td><td className="n">{ev.players.filter((p) => p.tier === t).length}</td></tr>)}</tbody></table>
        </Panel>
      </div>
    </Page>
  )
}

function TeamsPage({ ev }: { ev: AuctionEvent }) {
  const [edit, setEdit] = useState<string | null>(null), t = edit ? teamOf(ev, edit) : null
  return (
    <Page title="Teams"><Panel><div className="scroll"><table>
      <thead><tr><th>Team</th><th>Owner</th><th className="n">Money left</th><th className="n">Players</th>{ev.rules.breaks && <th className="n">Breaks left</th>}<th></th></tr></thead>
      <tbody>{ev.teams.map((x) => { const s = statsOf(ev, x.id); return <tr key={x.id}><td><Chip ev={ev} id={x.id} name /></td><td>{x.owner}</td><td className="n">{cr(s.purse)}</td><td className="n">{s.squad.length}/{ev.rules.squad}</td>{ev.rules.breaks && <td className="n">{Math.max(0, ev.rules.breakCount - x.breaksUsed)}</td>}<td className="n acts"><button className="btn small" onClick={() => setEdit(x.id)}><Pencil />Edit</button><Link className="btn small" to={'/team/' + x.id}><ExternalLink />Open</Link></td></tr> })}</tbody>
    </table></div></Panel>
      {t && <Dialog title={t.name} open onClose={() => setEdit(null)} onSubmit={(f) => send({ type: 'team', id: t.id, patch: { name: String(f.get('name')), code: String(f.get('code')).toUpperCase(), owner: String(f.get('owner')), color: String(f.get('color')), ...(ev.rules.breaks && { breaksUsed: Math.max(0, ev.rules.breakCount - Number(f.get('breaks'))) }) } })}>
        <Field label="Name"><input name="name" required maxLength={18} defaultValue={t.name} /></Field>
        <Field label="Code"><input name="code" required pattern="[A-Za-z0-9]{2,3}" maxLength={3} defaultValue={t.code} /></Field>
        <Field label="Owner"><input name="owner" required maxLength={40} defaultValue={t.owner} /></Field>
        {ev.rules.breaks && <Field label="Breaks left"><input name="breaks" type="number" min={0} max={ev.rules.breakCount} defaultValue={Math.max(0, ev.rules.breakCount - t.breaksUsed)} /></Field>}
        <fieldset className="swatches"><legend>Colour</legend>{TEAM_COLORS.map((c) => { const by = ev.teams.find((o) => o.color === c && o.id !== t.id); return <label key={c} title={by ? `Used by ${by.name}` : c}><input type="radio" name="color" value={c} defaultChecked={c === t.color} disabled={!!by} aria-label={c} /><i style={tint(c)} /></label> })}</fieldset>
      </Dialog>}
    </Page>
  )
}

function PlayersPage({ ev }: { ev: AuctionEvent }) {
  const [role, setRole] = useState<Role | ''>(''), [tier, setTier] = useState<Tier | ''>(''), [status, setStatus] = useState(''), [q, setQ] = useState('')
  const [shuffle, setShuffle] = useState(false), [edit, setEdit] = useState<Player | 'new' | null>(null), [drop, setDrop] = useState<Player | null>(null), [formTier, setFormTier] = useState<Tier>('C')
  const rows = ev.players.filter((p) => (!role || p.role === role) && (!tier || p.tier === tier) && (!status || p.status === status) && (p.name.toLowerCase().includes(q.toLowerCase()) || String(p.no) === q.trim())).sort((a, b) => a.no! - b.no!)
  const open = (p: Player | 'new') => { setFormTier(p === 'new' ? 'C' : p.tier); setEdit(p) }
  const old = edit && edit !== 'new' ? edit : null, [lo, hi] = TIER_POINTS[formTier]
  return (
    <Page title="Players" action={<div className="acts">{ev.status === 'setup' && <button className="btn" onClick={() => setShuffle(true)}><Shuffle />Shuffle numbers</button>}<button className="btn" onClick={() => exportNumbers(ev)}><Download />Number list</button><button className="btn primary" onClick={() => open('new')}><Plus />Add player</button></div>}>
      <div className="poolsplit">
        <Panel>
          <div className="filters">
            <input type="search" placeholder="Name or number" aria-label="Search by name or number" value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)}><option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[ev.skin][r]}</option>)}</select>
            <select aria-label="Tier" value={tier} onChange={(e) => setTier(e.target.value as Tier)}><option value="">All tiers</option>{TIERS.map((t) => <option key={t}>{t}</option>)}</select>
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option><option value="pool">To come</option><option value="sold">Sold</option><option value="unsold">Unsold</option></select>
            <span className="count">{rows.length} players</span>
          </div>
          <div className="scroll"><table>
            <thead><tr><th className="n">No.</th><th>Player</th><th>Role</th><th>Tier</th><th className="n">Points</th><th className="n">Base</th><th>Status</th><th></th></tr></thead>
            <tbody>{rows.map((p) => { const fixed = p.status === 'sold' || ev.lot?.playerId === p.id; return <tr key={p.id}><td className="n"><b>{p.no}</b></td><td><span className="withicon"><Face p={p} />{p.name}</span></td><td>{ROLE_ONE[ev.skin][p.role]}</td><td><TierMark tier={p.tier} /></td><td className="n">{p.points}</td><td className="n">{cr(ev.rules.base[p.tier])}</td>
              <td>{p.status === 'sold' ? <span className="soldto"><Chip ev={ev} id={p.soldTo!} />{cr(p.price!)}</span> : ev.lot?.playerId === p.id ? 'On now' : p.status === 'unsold' ? 'Unsold' : 'To come'}</td>
              <td className="n acts">{fixed ? <Lock size={14} aria-label="Locked" /> : <><button className="btn small" aria-label={`Edit ${p.name}`} onClick={() => open(p)}><Pencil /></button><button className="btn small" aria-label={`Remove ${p.name}`} onClick={() => setDrop(p)}><Trash2 /></button></>}</td></tr> })}</tbody>
          </table>{!rows.length && <p className="none">No players match</p>}</div>
        </Panel>
        <Panel title="Pool"><table className="matrix"><thead><tr><th></th>{TIERS.map((t) => <th key={t} className="n">{t}</th>)}<th className="n">All</th><th className="n">Needed</th></tr></thead>
          <tbody>{ROLES.map((r) => { const all = ev.players.filter((p) => p.role === r), need = ev.rules.roleMin[r] * ev.teams.length; return <tr key={r}><td>{ROLE_NAMES[ev.skin][r]}</td>{TIERS.map((t) => <td key={t} className="n">{all.filter((p) => p.tier === t).length}</td>)}<td className="n"><b>{all.length}</b></td><td className="n" data-short={all.length < need}>{need}</td></tr> })}
            <tr className="sum"><td>All</td>{TIERS.map((t) => <td key={t} className="n">{ev.players.filter((p) => p.tier === t).length}</td>)}<td className="n"><b>{ev.players.length}</b></td><td className="n">{ev.rules.squad * ev.teams.length}</td></tr></tbody></table></Panel>
      </div>
      {edit && <Dialog title={old ? 'Edit player' : 'Add player'} open onClose={() => setEdit(null)} onSubmit={(f) => send({ type: 'savePlayer', player: { ...(old ?? { id: '', status: 'pool' as const }), name: String(f.get('name')), role: f.get('role') as Role, tier: formTier, points: Number(f.get('points')) } })}>
        <Field label="Name"><input name="name" required maxLength={32} defaultValue={old?.name} autoFocus /></Field>
        <Field label="Role"><select name="role" defaultValue={old?.role}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_ONE[ev.skin][r]}</option>)}</select></Field>
        <Field label="Tier"><select value={formTier} onChange={(e) => setFormTier(e.target.value as Tier)}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label={`Points, ${lo} to ${hi}`}><input key={formTier} name="points" type="number" required min={lo} max={hi} defaultValue={old && old.tier === formTier ? old.points : lo} /></Field>
      </Dialog>}
      {shuffle && <Dialog title="Give every player a new number?" submit="Shuffle" open onClose={() => setShuffle(false)} onSubmit={() => send({ type: 'shuffle' })}><p>Any number list or slips you have already printed will be wrong.</p></Dialog>}
      {drop && <Dialog title={`Remove ${drop.name}?`} submit="Remove player" open onClose={() => setDrop(null)} onSubmit={() => send({ type: 'removePlayer', id: drop.id })}>{null}</Dialog>}
    </Page>
  )
}

const CRITERIA = ['Clarity', 'Key buys', 'Risk', 'Delivery']
function Results({ ev }: { ev: AuctionEvent }) {
  return (
    <Page title="Results" action={<button className="btn" onClick={() => exportScores(ev)}><Download />Export scores</button>}>
      <Panel title="Scores"><Leaderboard ev={ev} /></Panel>
      <Panel title="Pitch marks"><div className="scroll"><table>
        <thead><tr><th>Team</th>{CRITERIA.map((c) => <th key={c}>{c} <small>/5</small></th>)}<th className="n">Total <small>/20</small></th></tr></thead>
        <tbody>{ev.teams.map((t) => <tr key={t.id}><td><Chip ev={ev} id={t.id} name /></td>{CRITERIA.map((c, i) => <td key={c}><span className="marks" role="group" aria-label={`${t.name}, ${c}`}>{[0, 1, 2, 3, 4, 5].map((m) => <button key={m} aria-pressed={t.pitch?.[i] === m} onClick={() => { const pitch = [...(t.pitch ?? [0, 0, 0, 0])] as [number, number, number, number]; pitch[i] = m; send({ type: 'team', id: t.id, patch: { pitch } }) }}>{m}</button>)}</span></td>)}<td className="n"><b>{t.pitch ? t.pitch.reduce((a, b) => a + b, 0) : '–'}</b></td></tr>)}</tbody>
      </table></div></Panel>
      <h2 className="sub">Fair price</h2>
      <p className="lead">What a player’s points are worth: 52 points is {cr(fairPrice(52))} Cr, 67 is {cr(fairPrice(67))} Cr and 82 is {cr(fairPrice(82))} Cr. Paying less than this earns Value marks and paying more loses them. Nobody sees it during the auction.</p>
      <div className="two"><Panel title="Paid against fair price"><PriceChart ev={ev} /></Panel><Panel title="Saved or overpaid, ₹ Cr"><SavingsChart ev={ev} /></Panel></div>
    </Page>
  )
}

type Invite = { user: User; token: string }
function InviteDialog({ invite, lan, onClose }: { invite: Invite; lan: string[]; onClose: () => void }) {
  const box = useRef<HTMLInputElement>(null), local = ['localhost', '127.0.0.1'].includes(location.hostname)
  const copy = async () => {
    box.current!.select()
    // The clipboard API is missing on plain http, which is normal on a venue network.
    try { await navigator.clipboard.writeText(box.current!.value) } catch { document.execCommand('copy') }
    notify('Link copied')
  }
  return (
    <dialog ref={(el) => { if (el && !el.open) el.showModal() }} onClose={onClose}>
      <form method="dialog">
        <h2>Link for {invite.user.name}</h2>
        <div className="copyrow"><input ref={box} readOnly aria-label="Invite link" value={`${location.origin}/join#${invite.token}`} onFocus={(e) => e.target.select()} /><button type="button" className="btn" onClick={copy}><Copy />Copy</button></div>
        <p>Works once, for 7 days.</p>
        {local && <p className="formerror">This link only opens on this computer.{lan[0] && location.port !== '5173' && ` For other devices, open this site at http://${lan[0]}:${location.port} first.`}</p>}
        <footer><button className="btn primary">Done</button></footer>
      </form>
    </dialog>
  )
}
const ROLE_LABEL = { Admin: 'Admin', Operator: 'Console operator', Auctioneer: 'Auctioneer', Team: 'Team' } as const
function UsersPage({ ev }: { ev: AuctionEvent }) {
  const { users, lan } = useMeta()
  const [edit, setEdit] = useState<User | 'new' | null>(null), [role, setRole] = useState<User['role']>('Team'), [invite, setInvite] = useState<Invite | null>(null), [drop, setDrop] = useState<User | null>(null)
  const old = edit && edit !== 'new' ? edit : null, admins = users.filter((u) => u.role === 'Admin' && u.active && u.joined)
  const open = (u: User | 'new') => { setRole(u === 'new' ? 'Team' : u.role); setEdit(u) }
  const attempt = (work: Promise<unknown>) => void work.catch((e: Error) => notify(e.message))
  return (
    <Page title="People" action={<button className="btn primary" onClick={() => open('new')}><Plus />Add person</button>}>
      <Panel><div className="scroll"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Team</th><th>Sealed bids</th><th>Access</th><th></th></tr></thead>
        <tbody>{users.map((u) => { const last = admins.length === 1 && admins[0].id === u.id; return <tr key={u.id}><td><b>{u.name}</b></td><td>{u.email}</td><td>{ROLE_LABEL[u.role]}</td><td>{u.team ? <Chip ev={ev} id={u.team} name /> : '–'}</td><td>{u.role === 'Team' ? (u.canBid ? 'Can send' : 'View only') : '–'}</td>
          <td><button className="btn small" disabled={last} aria-pressed={u.active && u.joined} onClick={() => attempt(api('PUT', '/users/' + u.id, { ...u, active: !u.active }))}>{!u.active ? 'Suspended' : u.joined ? 'Active' : 'Invited'}</button></td>
          <td className="n acts"><button className="btn small" disabled={!u.active} title={u.joined ? 'New password link' : 'Invite link'} aria-label={`Link for ${u.name}`} onClick={() => attempt(api<Invite>('POST', `/users/${u.id}/invite`).then(setInvite))}><Link2 /></button><button className="btn small" title="Edit" aria-label={`Edit ${u.name}`} onClick={() => open(u)}><Pencil /></button><button className="btn small" disabled={last} title="Remove" aria-label={`Remove ${u.name}`} onClick={() => setDrop(u)}><Trash2 /></button></td></tr> })}</tbody>
      </table></div></Panel>
      {edit && <Dialog title={old ? 'Edit person' : 'Add person'} submit={old ? 'Save' : 'Create link'} open onClose={() => setEdit(null)} onSubmit={async (f) => {
        const body = { name: f.get('name'), email: f.get('email'), role, team: role === 'Team' ? f.get('team') : undefined, canBid: role === 'Team' && f.get('canBid') === 'on', active: old?.active ?? true }
        if (old) await api('PUT', '/users/' + old.id, body)
        else setInvite(await api<Invite>('POST', '/users', body))
      }}>
        <Field label="Name"><input name="name" required maxLength={40} defaultValue={old?.name} autoFocus /></Field>
        <Field label="Email"><input name="email" type="email" required maxLength={120} defaultValue={old?.email} /></Field>
        <Field label="Role"><select value={role} disabled={!!old && admins.length === 1 && admins[0].id === old.id} onChange={(e) => setRole(e.target.value as User['role'])}>{(['Team', 'Operator', 'Auctioneer', 'Admin'] as const).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
        {role === 'Team' && <><Field label="Team"><select name="team" defaultValue={old?.team}>{ev.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field><label className="check"><input type="checkbox" name="canBid" defaultChecked={old?.canBid ?? true} />Can send sealed bids</label></>}
      </Dialog>}
      {drop && <Dialog title={`Remove ${drop.name}?`} submit="Remove user" open onClose={() => setDrop(null)} onSubmit={async () => { await api('DELETE', '/users/' + drop.id) }}>{null}</Dialog>}
      {invite && <InviteDialog invite={invite} lan={lan} onClose={() => setInvite(null)} />}
    </Page>
  )
}
