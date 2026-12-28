import { cr, scoreboard, statsOf, teamOf, toCome } from '../engine/rules.ts'
import { useEvent } from '../live.ts'
import { Board } from '../ui/Board.tsx'
import { TierMark, tint, useAwake } from '../ui/common.tsx'

export function PublicView() {
  const ev = useEvent()
  useAwake()
  const lead = ev.lot?.bids[ev.lot.bids.length - 1]?.team
  const ranks = ev.screen === 'leaderboard' || ev.status === 'nominating' || ev.status === 'complete'
  const sold = ev.players.filter((p) => p.soldAt).sort((a, b) => b.soldAt! - a.soldAt!).slice(0, 4)
  const scores = scoreboard(ev), top = Math.max(1, scores[0].total)
  return (
    <main className="public">
      <header><span className="mark">Bid<i>&amp;</i>Build</span><span>{ev.name}</span><span className="left">{ev.status === 'complete' ? 'Final squads' : `${toCome(ev)} players to come`}</span></header>
      {ranks ? (
        <ol className="podium">{scores.map((s, i) => { const t = teamOf(ev, s.team); return (
          <li key={s.team} style={tint(t.color)}><b>{i + 1}</b><span className="chip">{t.code}</span><span className="name">{t.name}</span><i className="bar"><i style={{ width: (s.total / top) * 100 + '%' }} /></i><strong>{s.total.toFixed(1)}</strong></li>
        ) })}</ol>
      ) : <Board ev={ev} big />}
      <ul className="recent" aria-label="Recent sales">{sold.map((p) => <li key={p.id} style={tint(teamOf(ev, p.soldTo!).color)}><b className="chip">{teamOf(ev, p.soldTo!).code}</b><span>{p.name}</span><TierMark tier={p.tier} /><strong>{cr(p.price!)}</strong></li>)}</ul>
      <ul className="purses">{ev.teams.map((t) => { const s = statsOf(ev, t.id); return (
        <li key={t.id} style={tint(t.color)} data-lead={lead === t.id}><header><b>{t.name}</b></header><strong>{cr(s.purse)}</strong><i className="mini"><i style={{ width: (s.purse / ev.rules.purse) * 100 + '%' }} /></i><span>{s.squad.length}/{ev.rules.squad} players</span></li>
      ) })}</ul>
    </main>
  )
}
