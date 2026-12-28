import { useState } from 'react'
import { alertsFor, toCome } from '../engine/rules.ts'
import { useEvent, useNow } from '../live.ts'
import { Alerts, Panel, Tabs, TopBar, useAwake } from '../ui/common.tsx'
import { Board } from '../ui/Board.tsx'
import { Controls } from '../ui/Controls.tsx'
import { Pace } from '../ui/Pace.tsx'
import { Bids, Leaderboard, Sales, TeamTable, Upcoming } from '../ui/tables.tsx'

export function Auctioneer() {
  const ev = useEvent(), now = useNow(1000)
  const [tab, setTab] = useState<'bids' | 'ranks' | 'sales'>('bids')
  useAwake()
  const alerts = alertsFor(ev, now)
  return (
    <div className="screen auctioneer">
      <TopBar ev={ev} role="Auctioneer" guide="auctioneer" />
      <main className="console">
        <div className="main">
          <Board ev={ev} />
          <Panel title="Teams" className="fill"><TeamTable ev={ev} controls keys /></Panel>
          <Panel title="Next up" extra={<span className="count">{toCome(ev)} left</span>}><Upcoming ev={ev} count={6} /></Panel>
        </div>
        <aside className="rail">
          <Panel><Controls ev={ev} keys /></Panel>
          <Panel title="Pace"><Pace ev={ev} /></Panel>
          <Panel title="Alerts" extra={alerts.length > 0 && <span className="count">{alerts.length}</span>} className="alertpanel"><Alerts ev={ev} items={alerts} /></Panel>
          <Panel className="fill" extra={<Tabs value={tab} onChange={setTab} options={[['bids', 'Bids'], ['ranks', 'Leaderboard'], ['sales', 'Sold']]} />}>
            {tab === 'bids' ? <Bids ev={ev} /> : tab === 'ranks' ? <Leaderboard ev={ev} compact /> : <Sales ev={ev} />}
          </Panel>
        </aside>
      </main>
    </div>
  )
}
