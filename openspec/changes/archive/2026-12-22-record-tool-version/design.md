## Context

`pi-code-review` sets the resource attributes `service.name` and `service.version` in `src/tracing.ts`. Each OTLP request has them in `resourceSpans[].resource.attributes`. `parseTraceRequest` reads only the spans, so the resource is lost. The table `runs` has no column for it. The database uses ordered migrations in `MIGRATIONS` (`src/db/database.ts`).

## Goals / Non-Goals

**Goals:**
- Keep the tool version of each new run, and show it in the API and the UI.

**Non-Goals:**
- No change to `pi-code-review`.
- No version for a run that is already stored. The value is not in the database.
- No tool version for `publish` traces. Only the `runs` of `review` get the column.
- No filter by version.

## Decisions

### Decision 1: Put the version on each parsed span

`ParsedSpan` gets the field `toolVersion: string | null`. `parseTraceRequest` reads `service.version` of the resource once and sets it on each span of that resource. The store then needs no new data structure.

Alternative: change the return type to give the resource apart from the spans. Rejected: it changes every caller and test.

### Decision 2: Keep the first version of a trace

The store updates the run with `tool_version = COALESCE(tool_version, @version)`. A run gets the version from the first request that has one, not only from the root span. A run in progress then shows the version too. A request with no version cannot erase it.

### Decision 3: One migration, one empty column

A new migration runs `ALTER TABLE runs ADD COLUMN tool_version TEXT`. Old rows keep `NULL`. The API returns `null`, and the UI shows a dash. A `NULL` is an honest value: the service did not keep the version at that time.

### Decision 4: Name and place in the UI

The API field is `toolVersion`, the same camelCase style as the other fields. The list gets a column after the model. The run page adds a row `版本`. The orchestration page adds the version after the model in the title, as `model・version・duration`, and only when the version exists.

## Risks / Trade-offs

- A deployment must run the new migration. The service applies migrations at start, so a restart is enough. The user deploys the production service.
- A version string of an unknown shape is stored as it is. The UI shows it as text.

## Local SPEC.md sync notes

- `src/SPEC.md`: no change expected (the lines for `db/` and `ingest/` stay true). Check at sync time. Capabilities: `trace-ingest`, `run-query-api`.
- `web/SPEC.md`: no change expected. Capability: `run-viewer`.
