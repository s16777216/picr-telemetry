## Why

A run does not show which version of `pi-code-review` made it. `pi-code-review` already sends the version as the resource attribute `service.version`, but the service drops it. After a release, a person cannot tell if a run used the old or the new version. A run that is already stored cannot get its version later, so the service must keep it now.

## What Changes

- The ingest reads `service.version` from the resource of each trace request and keeps it on the run record as the tool version.
- A run that arrived before this change has no tool version. The database migration adds an empty column.
- `GET /api/runs` and `GET /api/runs/:traceId` return the field `toolVersion`.
- The run list has a column for the version. The run page and the orchestration page show the version next to the model.
- `pi-code-review` does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `trace-ingest`: the requirement "Keep a record of each review run" also keeps the tool version.
- `run-query-api`: the run record that the API returns has the field `toolVersion`.
- `run-viewer`: the run list and the two run pages show the tool version.

## Impact

- `src/ingest/parse.ts`: read the resource attribute and put it on each parsed span.
- `src/ingest/store.ts`: write the tool version to the run record.
- `src/db/database.ts`: a new migration that adds the column `tool_version` to `runs`.
- `src/api/routes.ts`: the field `toolVersion` in the run record.
- `web/src/model.ts`, `RunsPage.tsx`, `RunPage.tsx`, `OrchestrationPage.tsx`: show the version.
- Tests in each of these areas.
