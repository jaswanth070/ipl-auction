# Bid & Build

Live auction for eight teams. Needs Node 24 or later.

## Run an event

```
npm install
npm run build
npm start
```

The server prints its address for other devices and, on the first run, a setup code. Open the site from the printed network address, create the admin account with the code, then add people under **Users** and send each their link.

The **Guide** button in the header walks each role through its screen.

`/live` is the public screen and needs no sign-in.

## Develop

`npm run dev` serves http://localhost:5173 on this computer only. `npm test` runs the engine, solver and server tests. `SEEDS=24 npm test` runs the longer solver check.

## Settings

| Variable | Default | |
|---|---|---|
| `PORT` | 8787 | |
| `HOST` | 0.0.0.0 | `127.0.0.1` keeps it on this computer |
| `DATA_DIR` | ./data | Accounts and events. Back this folder up |
| `TRUST_PROXY` | off | Set to `1` only behind an HTTPS reverse proxy that sets `X-Forwarded-For` and `X-Forwarded-Proto` and passes `Host` through |

Over plain HTTP, passwords are readable to others on the same network. Use HTTPS on any network you do not control.

## Deploy

Every push to `main` is tested and built by GitHub Actions, which publishes the result to the `deploy` branch. The server checks that branch every minute, installs a new build, and goes back to the previous one if it does not start. It waits while an auction is live, so pause or finish the auction to let an update through.

To prepare a new Ubuntu server, copy the `deploy` folder to it, open ports 80 and 443, and run:

```
sudo bash deploy/setup.sh <hostname> <repository url>
```

On the server:

| | |
|---|---|
| Setup code and app log | `sudo journalctl -u bidbuild` |
| Deployment log | `sudo journalctl -u bidbuild-deploy` |
| Data | `/var/lib/bidbuild`, with a copy in `backups` from each start |

Changes to `setup.sh`, `deploy.sh`, the service files or the Caddyfile need `setup.sh` to be run again.

## Layout

- `src/engine` rules, scoring and the auction state machine, shared by server and browser
- `server` accounts, permissions, live sync and the safe-purse solver
- `src/views`, `src/ui` screens
