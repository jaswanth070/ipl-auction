// Copies the database before each start, so a bad version cannot cost any data. Keeps the last 20.
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, backup } from 'node:sqlite'

const dir = process.env.DATA_DIR, file = join(dir, 'auction.db'), out = join(dir, 'backups')
if (existsSync(file)) {
  mkdirSync(out, { recursive: true })
  const db = new DatabaseSync(file)
  await backup(db, join(out, `${new Date().toISOString().replace(/[:.]/g, '-')}.db`))
  db.close()
  for (const old of readdirSync(out).sort().slice(0, -20)) rmSync(join(out, old))
}
