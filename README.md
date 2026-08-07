# omp-lb

A local control panel for **omp**. It reads your `~/.omp/agent` data and lets you view and manage
accounts, quota, sessions, models, and usage from a browser. Zero dependencies, zero build step.

- **Accounts** — enable/disable/remove credentials, "use only this", copy token, see real per-account quota.
- **Sessions** — browse prompt history by session + full-text search.
- **Models** — model catalog per provider + your configured roles.
- **Usage** — prompt-activity chart, per-account quota windows, model recency.
- **System** — theme/accent picker, cache inspector, backups, config viewer.

Quota is read from omp's own cached usage reports — omp-lb does **not** proxy your requests.

---

## Requirements

- **Node ≥ 22** (uses the built-in `node:sqlite`). Check with `node --version`.
- **omp** installed (so `~/.omp/agent/agent.db` exists).

No `npm install` needed — there are no dependencies.

---

## Start

From the project folder:

```bash
node server.mjs           # http://127.0.0.1:8787
node server.mjs --open    # also open it in your browser
```

Or via npm scripts:

```bash
npm start                 # node server.mjs
npm run open              # node server.mjs --open
```

Leave it running; open **http://127.0.0.1:8787** in any browser.

### Run it in the background

```bash
nohup node server.mjs >/tmp/omp-lb.log 2>&1 &
```

---

## Stop

- **Foreground:** press `Ctrl+C` in the terminal running it.
- **Background / another terminal:**

```bash
# by port (most reliable)
lsof -ti:8787 | xargs kill

# or by process
pkill -f "omp-lb/server.mjs"
```

---

## Options

| Flag | Description |
| --- | --- |
| `--open` | Open the dashboard in your default browser on start |
| `--port N` | Listen on port `N` (default `8787`) |
| `--no-backup` | Skip the automatic startup backup |
| `--version` | Print the version and exit |
| `--help` | Show usage and exit |

| Env var | Description |
| --- | --- |
| `OMP_DB` | Path to `agent.db` (default `~/.omp/agent/agent.db`); the sibling `history.db`, `models.db`, `config.yml`, `models.yml` are picked up from the same folder |
| `OMP_LB_PORT` | Default port (overridden by `--port`) |

Examples:

```bash
node server.mjs --port 8800 --open
OMP_DB=/path/to/agent.db node server.mjs
```

---

## Install as a command (optional)

```bash
npm install -g .     # from the project folder
omp-lb --open        # run from anywhere
```

---

## Notes

- **Loopback only.** It binds `127.0.0.1` — nothing is exposed to your network. Each person runs their own.
- **Backups.** Every write (and startup, unless `--no-backup`) makes a `VACUUM INTO` snapshot in `./backups/`
  (the newest 20 are kept). Restore by copying a snapshot back over `~/.omp/agent/agent.db` while omp is closed.
- **omp must reload to see changes.** A running omp session loads credentials into memory at startup and only
  re-reads on login/logout/refresh. Enable/disable changes reliably affect **new** sessions — restart omp or
  start a new session to apply them mid-flight. The status bar shows whether an omp process is running.
- **Read-only for history/models.** `history.db` and `models.db` are opened read-only; only `agent.db` is written.
- **Offline.** Fonts (Geist) are self-hosted under `public/fonts/`, so it works with no internet.

---

## Share it with the team

Copy the whole `omp-lb/` folder (it includes `public/` and the fonts), then on each machine:

```bash
node server.mjs --open     # needs Node ≥ 22; nothing else to install
```

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `port 8787 is in use` | `node server.mjs --port 8788` (it suggests the next port too) |
| `agent.db not found` | Make sure omp is installed, or set `OMP_DB=/path/to/agent.db` |
| `needs Node >= 22` | Upgrade Node (`node --version` must be 22+) |
| History/Models tabs empty | `history.db` / `models.db` missing in the data dir — other tabs still work |
| Changes not reflected in omp | Restart omp / start a new session (see notes above) |
