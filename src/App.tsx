import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { WifiOff } from 'lucide-react'
import type { User } from './engine/types.ts'
import { useLink, useMaybeEvent, useNotice, useSession } from './live.ts'
import { Join, SignIn } from './views/SignIn.tsx'
import { Operator } from './views/Operator.tsx'
import { Auctioneer } from './views/Auctioneer.tsx'
import { TeamPortal } from './views/TeamPortal.tsx'
import { PublicView } from './views/PublicView.tsx'
import { Practice } from './views/Practice.tsx'
import { Admin } from './views/Admin.tsx'

const homeOf = (u: User) => (u.role === 'Admin' ? '/admin' : u.role === 'Operator' ? '/console' : u.role === 'Auctioneer' ? '/auctioneer' : '/team/' + u.team)

/** The server enforces access. This only avoids showing screens that would not work. */
function Only({ roles, children }: { roles: User['role'][]; children: ReactNode }) {
  const { user } = useSession(), event = useMaybeEvent(), { id } = useParams()
  if (!user) return <Navigate to="/" replace />
  if (!roles.includes(user.role) || (user.role === 'Team' && id !== user.team)) return <Navigate to={homeOf(user)} replace />
  return event ? children : <Waiting />
}
const Waiting = () => <div className="waiting"><span className="mark">Bid<i>&amp;</i>Build</span></div>

function Notices() {
  const { n, text } = useNotice(), link = useLink(), [shown, setShown] = useState(0)
  useEffect(() => { if (!n) return; setShown(n); const t = setTimeout(() => setShown(0), 3500); return () => clearTimeout(t) }, [n])
  return (
    <div className="notices" role="status">
      {link === 'lost' && <p className="lost"><WifiOff size={18} />Reconnecting</p>}
      {shown === n && n > 0 && <p key={n}>{text}</p>}
    </div>
  )
}

export function App() {
  const { ready, user } = useSession(), event = useMaybeEvent()
  const lot = event?.lot, sealed = !!lot?.sealed && (lot.phase === 'bidding' || lot.phase === 'revealed')
  // Every screen changes colour together for a sealed bid.
  useEffect(() => { document.documentElement.classList.toggle('sealed', sealed) }, [sealed])
  return (
    <>
      {!ready ? <Waiting /> : (
        <Routes>
          <Route path="/" element={user ? <Navigate to={homeOf(user)} replace /> : <SignIn />} />
          <Route path="/join" element={<Join />} />
          <Route path="/live" element={event ? <PublicView /> : <Waiting />} />
          <Route path="/leaderboard" element={event ? <PublicView board /> : <Waiting />} />
          <Route path="/admin/*" element={<Only roles={['Admin']}><Admin /></Only>} />
          <Route path="/practice" element={<Only roles={['Admin']}><Practice /></Only>} />
          <Route path="/console" element={<Only roles={['Admin', 'Operator']}><Operator /></Only>} />
          <Route path="/auctioneer" element={<Only roles={['Admin', 'Auctioneer']}><Auctioneer /></Only>} />
          <Route path="/team/:id" element={<Only roles={['Admin', 'Team']}><TeamPortal /></Only>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
      <Notices />
      <footer className="credit"><span>Designed and developed by <b>Jaswanth Madiya</b></span></footer>
    </>
  )
}
