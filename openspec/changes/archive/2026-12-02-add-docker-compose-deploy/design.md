## Context

See `proposal.md` for the reason. The service reads five environment variables and has no config file (`src/config.ts`). The build writes `dist/server` and `dist/web`. `findWebRoot()` in `src/main.ts` finds `dist/web` next to `dist/server`. `better-sqlite3` ships prebuilt binaries for Linux x64 on glibc. `docs/deploy.md` describes the `systemd` install on a VM.

## Goals / Non-Goals

**Goals:**
- Start the service with `docker compose up -d --build` and no tool on the host except Docker.
- Keep the database when the operator rebuilds or removes the container.
- Keep the `systemd` install working as before.

**Non-Goals:**
- No image publishing to a registry.
- No reverse proxy, TLS, or login.
- No change to the service code.

## Decisions

### Decision 1: Two-stage image on `node:24-bookworm-slim`

The build stage runs `npm ci --ignore-scripts`, `npm run build`, and `npm prune --omit=dev`. The run stage copies `package.json`, `node_modules`, and `dist`. The run stage has no compiler and no source.

Alternative: `node:24-alpine`. It is smaller, but `better-sqlite3` needs a musl prebuilt binary. A missing binary forces a compile with `python3`, `make`, and `g++`. The slim image avoids this risk.

The `--ignore-scripts` flag is required. `better-sqlite3` ships its prebuilt binary in the package and has no install script. Without the flag, npm sees `binding.gyp` and runs `node-gyp rebuild`. That step fails because the image has no Python.

### Decision 2: Run as the `node` user with a named volume at `/data`

The image sets `DATABASE_PATH=/data/picr-telemetry.sqlite`. The `Dockerfile` creates `/data` and gives it to `node` (uid 1000). `compose.yaml` mounts the named volume `picr-data` at `/data`. SQLite uses WAL mode, so the database MUST NOT live in the container layer.

Alternative: a bind mount. It makes the host backup easy, but the host folder needs `chown 1000:1000`. The deploy page documents the bind mount as an option.

### Decision 3: Bind to `0.0.0.0` inside the container

`compose.yaml` sets `HOST=0.0.0.0`. A port mapping does not reach a process that listens on `127.0.0.1` in the container. The operator limits who can connect with the published address and the firewall (Decision 5).

### Decision 4: Health check with the Node runtime

The check runs `fetch('http://127.0.0.1:8080/healthz')` with `node -e`. The slim image has no `curl`. The check reuses the `/healthz` endpoint of the read API.

### Decision 5: Document the firewall; do not enforce it in `compose.yaml`

Docker writes its own `iptables` rules for published ports. A `ufw allow` rule does not limit them. `docs/deploy.md` gives two ways to limit access: bind each port to one host address, or add rules to the `DOCKER-USER` chain. The file `compose.yaml` publishes both ports on all addresses so that it works on a first try. The deploy page states the risk next to the command.

Alternative: bind to `127.0.0.1` by default. It is safer, but the ingest port then rejects the GitLab runner until the operator edits the file.

### Decision 6: Backup runs on the host

The image does not include `sqlite3`. The deploy page tells the operator to use a bind mount and run `sqlite3 ".backup"` on the host. The `.backup` command is safe while the service runs.

## Risks / Trade-offs

- [Docker bypasses `ufw`, so the two ports are open to the network] → The deploy page explains the `DOCKER-USER` rules and the address binding, and puts the warning before the start command.
- [A bind mount with the wrong owner makes the service fail to open the database] → The deploy page states the `chown 1000:1000` step. The service prints the reason and stops.
- [`docker compose up --build` on the VM needs access to the npm registry] → The operator builds the image where the registry is reachable. This risk is the same as for `npm ci` in the `systemd` install.
- [The `latest` image tag does not support a roll back] → Not handled. The operator rolls back with `git checkout` and a new build.

## Migration Plan

1. Stop the `systemd` service if it runs on the same host: `sudo systemctl disable --now picr-telemetry`.
2. Copy the SQLite file into the `/data` volume or a bind-mounted folder. Skip this step for a new install.
3. Run `docker compose up -d --build`. Check `curl http://127.0.0.1:8080/healthz`.
4. Roll back: run `docker compose down` and enable the `systemd` unit again. The volume keeps the data.

## Pending sync notes

- `SPEC.md` (repository root): done. The `Contents` list names `Dockerfile`, `compose.yaml`, and `.dockerignore`.
- No capability changes. No `src/SPEC.md` change.
