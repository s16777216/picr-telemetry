## Why

pi-code-review tries an agent run again when the run fails or stops at the token limit. In a real review of 514 files (2026-11-30), one agent run stopped at the token limit, and the second try succeeded. The run page listed the first try under "failed agent runs" and marked it red in the timeline. The review was complete, but the page showed it as if it had a problem.

## What Changes

- The service treats the agent runs that do the same work as tries of one work item: the same step, the same kind, the same review focus, the same file, and the same batch.
- A failed try is "retried" when its work item has a later try. A failed try is "failed" when it is the last try of its work item.
- The run page lists the error messages of the failed tries only. A run with only retried tries shows no error list. The timeline and the agent run page show the retried tries.
- The timeline marks a retried try as retried, in a color different from an error.
- The agent run page shows that a failed try was retried, and which try succeeded.
- The run page itself starts to require the list of error messages, which the code has since the check of `add-review-trace-server` but no spec has.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `run-viewer`: the timeline marks retried tries apart from errors, and a new requirement lists the failed agent runs of a run.

## Impact

- Code: `web/src/model.ts` (the grouping of tries), `web/src/RunPage.tsx`, `web/src/AgentPage.tsx`, `web/src/styles.css`.
- No change to the ingest, the database, or the read API. The UI computes the state from the spans that it already gets.
