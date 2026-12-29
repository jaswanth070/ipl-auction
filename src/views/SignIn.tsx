import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Cutout } from '../ui/common.tsx'
import { api, enter, useMaybeEvent, useSession } from '../live.ts'

/** Three faces for the front page. They say nothing about who is in the draw. */
const STARS = ['Jasprit Bumrah', 'Virat Kohli', 'MS Dhoni'].map((name, i) => ({ id: 's' + i, name, role: 'BAT', tier: 'A', points: 0, status: 'pool' }) as const)
function Frame({ children }: { children: ReactNode }) {
  const ev = useMaybeEvent()
  return <main className="entry"><div className="hero">{ev?.skin !== 'business' && <div className="stars">{STARS.map((p) => <Cutout key={p.id} p={p} />)}</div>}<h1>Bid<i>&amp;</i>Build</h1><p>{ev?.name}</p></div><div className="door">{children}</div></main>
}
function Form({ title, action, submit, children }: { title: string; action: string; submit: (f: FormData) => Promise<void>; children: ReactNode }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const go = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await submit(new FormData(e.currentTarget)) } catch (x) { setError((x as Error).message); setBusy(false) }
  }
  return <form onSubmit={go}><h2>{title}</h2>{children}{error && <p className="formerror" role="alert">{error}</p>}<button className="btn primary" disabled={busy}>{action}</button></form>
}
const Input = ({ label, ...rest }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) => <label className="field"><span>{label}</span><input required {...rest} /></label>

export function SignIn() {
  const { setup } = useSession()
  const values = (f: FormData) => Object.fromEntries(f)
  return (
    <Frame>
      {setup ? (
        <Form key="setup" title="Create the admin account" action="Create account" submit={(f) => enter('/setup', values(f))}>
          <Input label="Setup code, from the server window" name="code" autoComplete="off" autoFocus />
          <Input label="Name" name="name" maxLength={40} autoComplete="name" />
          <Input label="Email" name="email" type="email" autoComplete="username" />
          <Input label="Password, 10 characters or more" name="password" type="password" minLength={10} maxLength={200} autoComplete="new-password" />
        </Form>
      ) : (
        <Form key="login" title="Sign in" action="Sign in" submit={(f) => enter('/login', values(f))}>
          <Input label="Email" name="email" type="email" autoComplete="username" autoFocus />
          <Input label="Password" name="password" type="password" maxLength={200} autoComplete="current-password" />
        </Form>
      )}
      <p className="watch"><Link to="/live">Watch the auction</Link><Link to="/leaderboard">See the leaderboard</Link></p>
    </Frame>
  )
}

export function Join() {
  // The token sits after the # so it never reaches server logs.
  const [token] = useState(() => location.hash.slice(1)), nav = useNavigate()
  const [who, setWho] = useState<{ name: string; email: string } | null>(null), [error, setError] = useState('')
  useEffect(() => { api<{ name: string; email: string }>('POST', '/invite', { token }).then(setWho, (e: Error) => setError(e.message)) }, [token])
  return (
    <Frame>
      {who ? (
        <Form title={`Welcome, ${who.name}`} action="Set password" submit={async (f) => { await enter('/join', { token, password: f.get('password') }); nav('/', { replace: true }) }}>
          <Input label="Email" name="email" value={who.email} readOnly autoComplete="username" />
          <Input label="Password, 10 characters or more" name="password" type="password" minLength={10} maxLength={200} autoComplete="new-password" autoFocus />
        </Form>
      ) : error && <><h2>{error}</h2><Link to="/" className="watch">Sign in</Link></>}
    </Frame>
  )
}
