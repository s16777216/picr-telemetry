## Why

The orchestration view has a "誰提出" column and a "去重" column, but both show "未記錄". `pi-code-review` now writes the missing data: the event `picr.finding.deduplicated`, and the attribute `picr.focus` on `picr.finding.dropped`. The view must read them, so a person can see which review focus proposed a finding and what the deduplication step did with it.

## What Changes

- The orchestration view reads the event `picr.finding.deduplicated` and joins it to the other events of a finding.
- The column "誰提出" shows the review focus of the finding.
- The column "去重" shows the outcome (`single`, `kept`, `merged`), the group number, and the corroboration.
- A finding that the deduplication step merges ends at that step: its row is dimmed and has no later result.
- The view reads `picr.focus` on `picr.finding.dropped`, so a dropped finding shows its review focus.
- A run from an older `pi-code-review` has none of these data. The two columns keep showing "未記錄" for such a run.
- The read API and the ingest do not change. They already pass all events and attributes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `run-viewer`: the requirement "Show the journey of each finding in a run" changes. The two columns show recorded data. "未記錄" shows only when the run has no such data.

## Impact

- `web/src/orchestration.ts`: new event name, new fields of `EventView` and `FindingRow`, new join rule.
- `web/src/OrchestrationPage.tsx`: the two cells of `JourneyRow`.
- `web/src/orchestration.test.ts`: new tests.
- `web/src/styles.css`: only if the new pills need a style.
- No change to `src/` (the server) and no database change.
