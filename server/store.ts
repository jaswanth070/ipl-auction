import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { AuctionEvent, Db, User } from '../src/engine/types.ts'

const DAY = 86400000
const SESSION_DAYS = 3, INVITE_DAYS = 7
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const newToken = () => randomBytes(32).toString('base64url')

const derive = (password: string, salt: Buffer) => new Promise<Buffer>((ok, fail) =>
  scrypt(password.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? fail(e) : ok(key))))
async function hashPassword(password: string) { const salt = randomBytes(16); return `${salt.toString('base64')}.${(await derive(password, salt)).toString('base64')}` }
const DUMMY = await hashPassword(newToken())
async function checkPassword(password: string, stored: string | null) {
  // Unknown accounts do the same work, so timing does not reveal which emails exist.
  const [salt, key] = (stored ?? DUMMY).split('.')
  const same = timingSafeEqual(await derive(password, Buffer.from(salt, 'base64')), Buffer.from(key, 'base64'))
  return same && stored !== null
}

interface Row { id: string; name: string; email: string; role: User['role']; team: string | null; can_bid: number; active: number; password: string | null }
const toUser = (r: Row): User => ({ id: r.id, name: r.name, email: r.email, role: r.role, team: r.team ?? undefined, canBid: r.role === 'Team' ? !!r.can_bid : undefined, active: !!r.active, joined: r.password !== null })
export type UserInput = Pick<User, 'name' | 'email' | 'role' | 'team' | 'canBid'>

export class Store {
  private sql: DatabaseSync
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.sql = new DatabaseSync(path)
    this.sql.exec(`
      PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, role TEXT NOT NULL, team TEXT, can_bid INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, password TEXT);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`)
    this.sql.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
    this.sql.prepare('DELETE FROM invites WHERE expires < ?').run(Date.now())
  }
  private row(where: 'id' | 'email', value: string) { return this.sql.prepare(`SELECT * FROM users WHERE ${where} = ?`).get(value) as unknown as Row | undefined }

  users() { return (this.sql.prepare('SELECT * FROM users ORDER BY rowid').all() as unknown as Row[]).map(toUser) }
  user(id: string) { const r = this.row('id', id); return r && toUser(r) }
  hasAdmin() { return !!this.sql.prepare("SELECT 1 FROM users WHERE role = 'Admin' AND password IS NOT NULL").get() }
  /** True when `id` is the only admin able to sign in. */
  isLastAdmin(id: string) {
    const admins = this.users().filter((u) => u.role === 'Admin' && u.active && u.joined)
    return admins.length === 1 && admins[0].id === id
  }
  emailTaken(email: string, except?: string) { const r = this.row('email', email); return !!r && r.id !== except }
  addUser(u: UserInput): User {
    const id = randomUUID()
    this.sql.prepare('INSERT INTO users (id, name, email, role, team, can_bid) VALUES (?, ?, ?, ?, ?, ?)').run(id, u.name, u.email, u.role, u.team ?? null, u.canBid ? 1 : 0)
    return this.user(id)!
  }
  updateUser(id: string, u: UserInput & { active: boolean }) {
    this.sql.prepare('UPDATE users SET name = ?, email = ?, role = ?, team = ?, can_bid = ?, active = ? WHERE id = ?').run(u.name, u.email, u.role, u.team ?? null, u.canBid ? 1 : 0, u.active ? 1 : 0, id)
    if (!u.active) this.endSessions(id)
  }
  removeUser(id: string) { this.sql.prepare('DELETE FROM users WHERE id = ?').run(id) }

  async setPassword(id: string, password: string) { this.sql.prepare('UPDATE users SET password = ? WHERE id = ?').run(await hashPassword(password), id) }
  async signIn(email: string, password: string) {
    const r = this.row('email', email)
    const ok = await checkPassword(password, r?.password ?? null)
    return ok && r!.active ? toUser(r!) : null
  }
  startSession(userId: string) {
    const token = newToken()
    this.sql.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), userId, Date.now() + SESSION_DAYS * DAY)
    return { token, maxAge: SESSION_DAYS * 86400 }
  }
  session(token: string | undefined) {
    if (!token) return null
    const s = this.sql.prepare('SELECT user_id FROM sessions WHERE token = ? AND expires > ?').get(digest(token), Date.now()) as { user_id: string } | undefined
    const u = s && this.user(s.user_id)
    return u?.active ? u : null
  }
  endSession(token: string) { this.sql.prepare('DELETE FROM sessions WHERE token = ?').run(digest(token)) }
  endSessions(userId: string) { this.sql.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId) }

  /** One live link per person. Issuing another cancels the last. */
  invite(userId: string) {
    const token = newToken()
    this.sql.prepare('INSERT OR REPLACE INTO invites VALUES (?, ?, ?)').run(digest(token), userId, Date.now() + INVITE_DAYS * DAY)
    return token
  }
  invited(token: string) {
    const r = this.sql.prepare('SELECT user_id FROM invites WHERE token = ? AND expires > ?').get(digest(token), Date.now()) as { user_id: string } | undefined
    const u = r && this.user(r.user_id)
    return u?.active ? u : null
  }
  /** Spend an invite. Only one caller can succeed. */
  useInvite(token: string) { return this.sql.prepare('DELETE FROM invites WHERE token = ?').run(digest(token)).changes === 1 }

  loadEvents(): Db | null {
    const active = this.sql.prepare("SELECT value FROM meta WHERE key = 'active'").get() as { value: string } | undefined
    const events = Object.fromEntries((this.sql.prepare('SELECT * FROM events ORDER BY rowid').all() as { id: string; body: string }[]).map((r) => [r.id, JSON.parse(r.body) as AuctionEvent]))
    return active && events[active.value] ? { activeId: active.value, events } : null
  }
  saveEvents(next: Db, prev?: Db) {
    this.sql.exec('BEGIN')
    try {
      for (const ev of Object.values(next.events)) if (prev?.events[ev.id] !== ev) this.sql.prepare('INSERT INTO events VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body').run(ev.id, JSON.stringify(ev))
      for (const id in prev?.events) if (!next.events[id]) this.sql.prepare('DELETE FROM events WHERE id = ?').run(id)
      if (prev?.activeId !== next.activeId) this.sql.prepare("INSERT OR REPLACE INTO meta VALUES ('active', ?)").run(next.activeId)
      this.sql.exec('COMMIT')
    } catch (e) { this.sql.exec('ROLLBACK'); throw e }
  }
  close() { this.sql.close() }
}
