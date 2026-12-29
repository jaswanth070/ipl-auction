import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createApp, lanAddresses } from './app.ts'

const root = join(import.meta.dirname, '..'), port = Number(process.env.PORT ?? 8787), host = process.env.HOST ?? '0.0.0.0'
const dist = join(root, 'dist')
const app = createApp({ dataFile: join(process.env.DATA_DIR ?? join(root, 'data'), 'auction.db'), dist: existsSync(dist) ? dist : undefined, trustProxy: process.env.TRUST_PROXY === '1' })

app.http.on('error', (e) => { console.error((e as { code?: string }).code === 'EADDRINUSE' ? `Port ${port} is in use. Set PORT to another number.` : e); process.exit(1) })
app.http.listen(port, host, () => {
  console.log(`Bid & Build server on http://localhost:${port}`)
  if (host === '0.0.0.0') for (const a of lanAddresses()) console.log(`  Other devices: http://${a}:${port}`)
  if (!app.store.hasAdmin()) console.log(`\n  First run. Setup code: ${app.setupCode}\n`)
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void app.close().then(() => process.exit(0)))
