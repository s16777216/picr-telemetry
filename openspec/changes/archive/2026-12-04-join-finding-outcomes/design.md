## Context

See `proposal.md` (Why). pi-code-review `trace-finding-outcomes` adds these events to the trace of a `review` run:

- On the root span: `picr.discussion.state` (one for each discussion of this tool at the start of the run) and `picr.finding` (one for each finding in the result).
- On the span of the verification step: `picr.finding.verdict`.
- On the span of the discussion judgment step: `picr.discussion.judgment`.
- On the span of the verify agent step: `picr.verify_agent.finding` and `picr.verify_agent.declaration`.

The `publish` trace has a root span `picr.publish` with the `picr.source.*` attributes and a link to the `review` trace. It has one span for each discussion write: `picr.publish.create_discussion` (file, line, anchor, severity), `picr.publish.reply` (discussion ID, anchor when the body has a finding marker), `picr.publish.resolve` and `picr.publish.reopen` (discussion ID). It also has `picr.host_request` and `picr.publish.status_comment` spans.

Today `src/ingest/store.ts` stores the events of a `review` trace in the `events` table with their attributes as JSON, and moves a long string to the `texts` table. It deletes a `publish` trace when its root arrives and keeps its trace ID in `ignored_traces` for 1 day. `src/ingest/parse.ts` does not read span links.

## Goals / Non-Goals

**Goals:**

- Keep the discussion writes of `publish` runs, with the anchor and the discussion ID.
- Join the outcome events and the discussion writes of one merge request into one track for each anchor, with a status.
- Show the tracks of one merge request in the web UI.

**Non-Goals:**

- Counts over many merge requests or over time. A later change can add them, probably with a table that the ingest fills (see Decision 3).
- Store the `publish` spans in the `spans` table, or show a `publish` run in the run list or the timeline.
- Scan GitLab for what people do after the last `review` run of a merge request.
- Change pi-code-review.

## Decisions

### Decision 1: Two tables for `publish`, not the `spans` table

Migration 2 adds two tables and drops `ignored_traces`:

- `publish_runs`: `trace_id` (key), `project_id`, `mr_iid`, `review_trace_id`, `started_at`, `ended_at`, `status`, `last_seen_at`. An index on `(project_id, mr_iid)`.
- `publish_writes`: `trace_id`, `span_id` (key together), `action` (`create`, `reply`, `resolve`, `reopen`), `time_ms` (the start of the span), `status`, `discussion_id`, `anchor`, `severity`, `file`, `line`, `end_line`. An index on `(trace_id)`.

The run list, the timeline, and the stale sweeper read only `runs` and `spans`, so they do not change. The writes are few and have fixed fields, so columns are simpler to join than JSON.

Alternative: store the `publish` spans in `spans` and add a kind to `runs`. It was not chosen: every query of the run list and every sweeper would need a filter, and the host request spans of `publish` have no use.

### Decision 2: Find a `publish` trace by its span names

A span named `picr.publish` with no parent, or a span whose name starts with `picr.publish.`, marks its trace as `publish`. Only `publish` uses these names. So a discussion write that arrives before its root is stored at once, with a `publish_runs` row that has no project yet. A `picr.host_request` span cannot tell its trace. When it arrives first, the service stores it as a `review` span, as today. The first `publish` span of the trace deletes it (`deleteTrace`). A `publish_runs` row then makes the service drop each later span of the trace that is not a discussion write. This row replaces `ignored_traces`.

`parse.ts` reads `links` of each span, and keeps the trace ID and the span ID of each link. The store reads only the first link of the `picr.publish` root.

### Decision 3: Join at read time, in a pure function

`GET /api/outcomes` reads the `review` runs of the merge request (index `runs_mr`), the events of those runs with an outcome name (key prefix `trace_id` of `events`), and the `publish_runs` and `publish_writes` of the merge request. A pure function `joinOutcomes(runs, events, publishRuns, writes)` in `src/api/outcomes.ts` builds the tracks. Tests call it with plain values.

The join at read time needs no new table for the `review` events, so it works for the events that the service already stored. The order of arrival does not matter: the tracks come from the stored data at each request. A merge request has tens of runs and hundreds of events at most, so the cost of one request is small.

Alternative: fill a table of tracks at ingest. It was not chosen for this change: a span can arrive again or out of order, so the ingest would need to compute the tracks again. A later change for counts over many merge requests can add it.

### Decision 4: The join keys and the status

- The track key is the anchor.
- The `picr.discussion.state` and `picr.discussion.judgment` events give a map from discussion ID to anchor. A `picr.verify_agent.declaration` event holds the anchor itself. A `reply` write without an anchor, a `resolve` write, and a `reopen` write go to the track of their discussion ID through this map. A write whose discussion ID is not in the map has no track. The answer lists these writes apart, as `unmatched`, so that a person can see them.
- Each event and write is one item of the track, with its time, its name, its run, and its attributes. The time of an event is its own time; the time of a write is `time_ms`.
- The status follows the spec "Return the finding outcomes of a merge request". The order of the checks is `fixed`, `resolved_by_person`, `open`, `not_published`, `dropped`.
- `fixed` means that this tool resolved the discussion. pi-code-review resolves a discussion only after the verify agent decides `resolve`, which it does after the judge finds it fixed. The `resolve` decision counts even when no `publish` run follows: the resolve write is then missing, but the next state event shows the result.
- The file and the line of a track come from its latest item that has them.
- Two findings that start on the same line have the same anchor. A real run on a merge request showed this: a `high` finding and a `medium` finding on one line made one track, and the track showed `medium`. So the severity of a track is the highest severity of the `picr.finding` events of the latest run that has them. A track without a `picr.finding` event takes the highest severity of its `create` writes. The latest run decides, so a later run can lower the severity.
- A track holds the IDs of all its discussions, in the order of their first item. The same anchor can belong to more than one discussion. The anchor must become unique in pi-code-review; this change does not fix that.

### Decision 5: The UI page

A new route `#mr-<project>-<mr>` shows `MergeRequestPage.tsx`. It reads `GET /api/outcomes`. The top line shows the count of each status. A status filter has one button for each status and one for all. A table has one row for each track. A row opens to the list of its items, each with a link to `#run-<traceId>` for a `review` item. A long reason or summary shows its first part and loads the full text on a click, as on the agent run page. The labels are in Traditional Chinese, as on the other pages. The run list links the merge request IID of each row, and the run page links it in its header.

## Risks / Trade-offs

- [A `picr.host_request` span of a `publish` trace arrives first and alone] → It gets a `running` run record until a `publish` span of the trace arrives. When no `publish` span arrives, the stale sweeper marks the run `error` after 30 minutes, as today for an ignored trace that arrives after its ID expired.
- [Migration 2 drops `ignored_traces`] → A span of a `publish` trace that the service ignored before the migration, and that arrives after it, creates a run record. pi-code-review sends a trace in less than 1 minute, so a restart during a `publish` run is the only case.
- [The anchor of a discussion is the anchor of its first finding] → Other findings on the same range have the same anchor and join the same track. The track lists all their summaries.
- [An anchor changes when the text of the line changes] → The new finding gets a new track. A `picr.verify_agent.finding` event with `picr.relates_to` names the discussion. The track shows this item, but the two tracks stay apart.
- [No `review` run after the last `publish` run] → The service cannot see a resolve by a person after the last run. The track stays `open`.

## Migration Plan

Migration 2 runs once when the service starts with the new code. It adds the two tables and drops `ignored_traces`. The stored runs and events stay. A rollback to the old code needs the database from before the migration, because the old code does not know schema version 2.

## Local SPEC.md updates

- `SPEC.md`: the purpose says that the service also keeps the discussion writes of `publish`. Done (synced, approved by the user).
- `src/SPEC.md`: the `ingest/` entry keeps the discussion writes in place of "drops `publish` traces", and the `api/` entry names the outcomes join. Done (synced, approved by the user).
- `web/SPEC.md`: the contents list `MergeRequestPage.tsx`. Done (synced, approved by the user).
