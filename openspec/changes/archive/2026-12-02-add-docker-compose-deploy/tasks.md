## 1. Image

- [x] 1.1 Add `.dockerignore` that excludes `node_modules`, `dist`, `data`, `.git`, and `.claude`. Verify that `docker build` does not copy these folders.
- [x] 1.2 Add `Dockerfile` with the build stage and the run stage from the design. Verify that `docker build -t picr-telemetry .` succeeds.
- [x] 1.3 Run the image with `docker run --rm picr-telemetry id -u` and verify that the output is `1000`.

## 2. Compose

- [x] 2.1 Add `compose.yaml` with both ports, the environment variables, the `picr-data` volume, and the health check. Verify that `docker compose config` prints no error.
- [x] 2.2 Run `docker compose up -d --build`. Verify that `curl http://127.0.0.1:8080/healthz` returns `{"status":"ok"}` and that the container becomes `healthy`.
- [x] 2.3 Send a sample trace to `http://127.0.0.1:4318/v1/traces` with the seed script. Run `docker compose restart`. Verify that the run is still in `GET /api/runs`.

## 3. Documentation

- [x] 3.1 Add a Docker Compose section to `docs/deploy.md` with the start, the update, and the migration steps. Verify that every command in it runs on the test host.
- [ ] 3.2 Add the firewall part with the `DOCKER-USER` rules and the address binding. State that `ufw` does not limit published ports. Verify the rules from a host outside the allowed network.
- [ ] 3.3 Add the backup part with the bind mount and the `chown 1000:1000` step. Verify that `sqlite3 ".backup"` makes a readable file while the service runs.
- [x] 3.4 Update the `Contents` list in `SPEC.md` for the new files. Verify that every new file in the repository root appears in the list.

## Known gaps at archive (2026-12-02)

- Tasks 3.2 and 3.3 are archived without the check. The test host runs Windows and has no `iptables` and no `sqlite3`.
- The text in `docs/deploy.md` for these two tasks is written but not tested. Test the `DOCKER-USER` rules (especially `--ctorigdstport`) and the `.backup` command on a Linux VM.
