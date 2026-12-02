## Why

The team can run the service only with `systemd` on a Linux VM. This setup needs Node 24, a service account, and manual build steps. A container image and a Compose file make the install and the update shorter, and make them the same on every host.

## What Changes

- Add a `Dockerfile` that builds the service in one stage and runs it in a second stage on `node:24-bookworm-slim`.
- Add `compose.yaml` that starts the service with the ingest port, the UI port, a data volume, a health check, and the settings from the environment.
- Add `.dockerignore` so the build context does not contain `node_modules`, `dist`, `data`, or `.git`.
- Add a Docker Compose section to `docs/deploy.md`. It covers the install, the update, the backup, and the firewall rules.
- No change to the service code, the settings, or the `systemd` unit.

## Capabilities

### New Capabilities

None. The change adds no behavior to the service.

### Modified Capabilities

None.

## Impact

- New files in the repository root: `Dockerfile`, `compose.yaml`, `.dockerignore`.
- Changed file: `docs/deploy.md`.
- No change to `src/`, `web/`, or the database schema.
- Docker publishes ports through its own `iptables` rules. A `ufw` rule does not limit them. The deploy page MUST tell the operator how to limit the two ports.
