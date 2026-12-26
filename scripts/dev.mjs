// Runs the API server and the Vite dev server together, on this computer only.
import { spawn } from 'node:child_process'
const run = (args, env = {}) => spawn(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...env } })
const children = [run(['--watch', '--disable-warning=ExperimentalWarning', 'server/index.ts'], { HOST: '127.0.0.1', PORT: '8787' }), run(['node_modules/vite/bin/vite.js'])]
const stop = () => { children.forEach((c) => c.kill()); process.exit() }
children.forEach((c) => c.on('exit', stop))
process.on('SIGINT', stop); process.on('SIGTERM', stop)
