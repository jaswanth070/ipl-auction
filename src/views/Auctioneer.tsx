import { useEffect, useState } from 'react'
import { undecided } from '../engine/reducer.ts'
import { alertsFor } from '../engine/rules.ts'
import { useEvent } from '../live.ts'
import { Alerts, TopBar, useAwake } from '../ui/common.tsx'
import { LastResult, NumberBoard, Stage } from '../ui/Stage.tsx'
import { LeftByRole, TeamTable } from '../ui/tables.tsx'

/** Read only. The auctioneer talks; the console operator does the pressing. */
export function Auctioneer() {
  const ev = useEvent(), alerts = alertsFor(ev)
  // Leave a result up for a moment, then show the numbers so the next one can be called.
  const result = ev.lot && !undecided(ev) ? ev.lot.playerId + ev.lotsPlayed : '', [seen, setSeen] = useState('')
  useEffect(() => { if (!result) return; const t = setTimeout(() => setSeen(result), 7000); return () => clearTimeout(t) }, [result])
  useAwake()
  const shown = result && seen === result ? { ...ev, lot: null } : ev
  return (
    <div className="screen">
      <TopBar ev={ev} role="Auctioneer" guide="auctioneer" />
      <main className="glance">
        <Stage ev={shown} idle={<NumberBoard ev={ev} />} />
        {alerts.length > 0 && <Alerts ev={ev} items={alerts.slice(0, 2)} />}
        <div className="sheet"><TeamTable ev={shown} /></div>
        <footer className="strip"><h2>Players available</h2><LeftByRole ev={ev} /></footer>
        <LastResult ev={ev} />
      </main>
    </div>
  )
}
