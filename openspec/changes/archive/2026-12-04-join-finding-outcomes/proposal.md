## Why

pi-code-review now records the outcome of each finding and discussion in its traces, with the anchor as the join key (pi-code-review change `trace-finding-outcomes`). The service stores the `review` events but shows them only as raw events of a span, and it drops the traces of `publish`. A team member cannot see which findings became discussions, which were fixed, and which a person resolved or answered. Without this view, the traces cannot show the precision of a review.

## What Changes

- The service keeps a record of each `publish` run and of each discussion write in it: create, reply, resolve, and reopen. Each write holds the discussion ID, the anchor, the severity, the file, and the line when the span has them. The service still drops the other spans of a `publish` trace: the host requests and the status comment.
- The service reads the link from the root span of `publish` to the `review` trace, and keeps the trace ID of that `review` run.
- A new read API returns the finding outcomes of one merge request. It joins the outcome events of all `review` runs and the discussion writes of all `publish` runs of that merge request by the anchor and the discussion ID. It gives one track for each anchor, with its status, its discussion, and its events in time order.
- The status of a track is one of: `dropped` (a step removed it and no run published it), `not_published`, `open`, `fixed` (this tool resolved the discussion), and `resolved_by_person`.
- A new page of the web UI shows the tracks of one merge request, with counts for each status. The run list and the run page link to it.
- The deletion of old data also deletes the old `publish` records. The ignored trace IDs are replaced by the `publish` records.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `trace-ingest`: "Drop the traces of publish runs" is replaced by a requirement that keeps the discussion writes of `publish` runs and drops the other spans. "Delete old data" covers the `publish` records.
- `run-query-api`: a new requirement returns the finding outcomes of a merge request.
- `run-viewer`: a new requirement shows the finding outcomes of a merge request, with links from the run list and the run page.

## Impact

- Code: `src/db/database.ts` (a second migration), `src/ingest/parse.ts` (span links), `src/ingest/store.ts`, `src/sweep.ts`, `src/api/` (a new route and the join), `web/src/` (a new page, routes, links), and their tests.
- Data: a new database schema version. The existing review data stays. `publish` traces from before this change were dropped, so the older tracks have no discussion writes.
- The tracks need pi-code-review with `trace-finding-outcomes`. The runs of an older client have no outcome events, and their merge requests show no tracks.
- Out of scope: counts over many merge requests, and what people do after the last `review` run of a merge request.
