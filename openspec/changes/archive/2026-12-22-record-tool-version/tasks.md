## 1. Ingest

- [x] 1.1 Add the migration that adds the column `tool_version` to `runs`.
- [x] 1.2 Read `service.version` from the resource in `parseTraceRequest`. Set `toolVersion` on each span of that resource.
- [x] 1.3 Write the tool version to the run record in the store with `COALESCE`, so a later request cannot erase it.

## 2. Read API

- [x] 2.1 Add `toolVersion` to the run record that `GET /api/runs` and `GET /api/runs/:traceId` return.

## 3. Web

- [x] 3.1 Add `toolVersion` to the `Run` type.
- [x] 3.2 Show the version in the run list, on the run page, and on the orchestration page.

## 4. Tests

- [x] 4.1 Test the parse of the resource attribute: present, absent, and not a string.
- [x] 4.2 Test the store: the first version stays, a request with no version keeps it, and an old row has `null`.
- [x] 4.3 Test the migration on a database that has the older schema.
- [x] 4.4 Test the API field with and without a version.

## 5. Check

- [x] 5.1 Run build, tests, lint, and format check.
- [x] 5.2 Start the service on a copy of the production database, send a trace with a version, and look at the three pages.
