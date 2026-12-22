## Context

`web/src/orchestration.ts` builds one `FindingRow` for each finding from the events `picr.finding.dropped`, `picr.finding.verdict`, `picr.verify_agent.finding`, and `picr.finding`. `OrchestrationPage.tsx` draws the table. The two cells "誰提出" and "去重" are fixed text "未記錄".

`pi-code-review` (trace-finding-origin, merged on master, not yet released) writes the new data:

- The event `picr.finding.deduplicated` for each finding that enters the deduplication step. It has the finding place (`picr.anchor`, `picr.file`, `picr.line`, `picr.summary`), `picr.focus`, `picr.dedup.outcome`, `picr.dedup.group`, and `picr.corroboration`.
- The attribute `picr.focus` on `picr.finding.dropped`.

The event comes from the step span or the run span. The view already collects events from all spans, so no server change is needed.

## Goals / Non-Goals

**Goals:**
- Show the review focus and the deduplication result of each finding.
- Keep old runs working with the text "未記錄".

**Non-Goals:**
- No change to the server, the read API, or the database.
- No new page, and no filter by review focus.
- No statistics over many runs.

## Decisions

### Decision 1: The deduplication event makes the row

A new event name `picr.finding.deduplicated` joins `EVENT_NAMES`. This event is the first event of a finding that has an anchor, so it makes the row. The later events join this row by `anchor|summary`, as they do now. The old rule stays for runs that have no such event.

Two findings of two focuses can have the same anchor and the same summary. Then the key is not free. The second row gets the key `anchor|summary|2`, and a later event joins the first row whose outcome is not `merged`. A `merged` finding has no later event, so this rule is correct.

Alternative: a join by group number. Rejected: only the deduplication events have it.

### Decision 2: Show "未記錄" by run, not by row

The model gets two flags: `hasFocus` (any event with `picr.focus`) and `hasDedup` (any event `picr.finding.deduplicated`). The cell shows "未記錄" only when the flag is false. A row that has no event in a run with the flag is empty. This is the case for a finding that the diff line check dropped before the deduplication step.

Alternative: show "未記錄" for each empty cell. Rejected: a person cannot tell an old run from a finding that never reached the step.

### Decision 3: The cells

- "誰提出": the text of `picr.focus`. For a `kept` finding of a group, it also shows the other focuses of the group, as small text.
- "去重": a pill with the outcome. `single` is a neutral pill, `kept` is a good pill with the corroboration (for example `kept ×2`), `merged` is a bad pill. A finding in a group also shows the text "組 N".
- A `merged` row gets the class `gone`, the same as a dropped row.
- Both cells follow the playback time: they are empty before the time of the event.

### Decision 4: Dropped events

`toEvent` reads `picr.focus` into a new field `focus`. A dropped row uses its own `focus`. A row with a deduplication event uses the focus of that event, or the focus of a later event when the first has none.

## Risks / Trade-offs

- The data exists only after `pi-code-review` releases the change and the CI component uses that version. Until then every run shows "未記錄". The test uses a real-shaped fake run.
- A finding whose summary the deduplication step changes would join a wrong row. The step does not change the summary, so the risk is low. The fallback by anchor stays.

## Local SPEC.md sync notes

- `web/SPEC.md`: the line for `src/orchestration.ts` may stay as it is. Check at sync time. Capability: `run-viewer`.
