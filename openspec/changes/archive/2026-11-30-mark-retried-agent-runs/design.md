## Context

See `proposal.md` (Why). Today `web/src/model.ts` has `agentRunErrors(spans)`, which lists the messages of every `picr.agent_run` span with the status `error`. `RunPage.tsx` shows that list as "失敗的 agent run" and marks each error span red in the timeline. `AgentPage.tsx` shows the status and the message of one agent run.

pi-code-review starts a new `picr.agent_run` span for each try, under the same step span, with the attributes `picr.agent.kind`, `picr.focus` or `picr.file`, `picr.batch`, and `picr.try`. A retry after the token limit also gets a new try number.

## Goals / Non-Goals

**Goals:**

- Tell a failed try that the client tried again from the last failed try of a work item, from the spans alone.

**Non-Goals:**

- No change to the ingest, the database, the read API, or the run state. A run with only retried tries keeps the state that its root span gives.
- No new attribute in pi-code-review.

## Decisions

### Decision 1: A work item is the step span plus kind, focus, file, and batch

`tryOutcomes(spans)` in `model.ts` groups the `picr.agent_run` spans by the key `parentId | kind | focus | file | batch`, sorts each group by `picr.try` (then by start time), and gives each failed span one outcome:

- `retried`: the span is not the last try of its group.
- `failed`: the span is the last try of its group.

It also gives, for each span, the last try of its group: its try number and whether it has an error.

- Alternative: compare only the try numbers in the whole run. Two batches or two files use the same try numbers, so the step and the work keys are necessary.

### Decision 2: The run page lists only the failed tries, and the timeline uses a warning mark

- `agentRunErrors` gets the outcomes and returns the messages of the failed tries with counts.
- The run page shows the list in the existing error box, only when it is not empty. A first version also listed the retried tries in a warning box; the user found that box not useful, so the retried tries show only in the timeline and on their agent run pages.
- The timeline shows "已重試" with the warning color for a retried span, and keeps "錯誤" with the error color for a failed span. The bar of a retried span uses the warning color.

### Decision 3: The agent run page names the last try

For a retried try, the page shows "已重試：第 N 次成功" or "已重試：第 N 次仍失敗" next to the status, from the outcome of its group, and keeps the error message box.

### Local `SPEC.md` files to refresh at sync

- `web/SPEC.md`: only if the description of `model.ts` changes.

## Risks / Trade-offs

- [A future client gives the same key to two different work items] → The key uses every attribute that pi-code-review sets for an agent run. A test covers two batches with the same focus.
- [A try is still running when the page loads] → The page shows the spans that it has. A failed try with no later span yet shows as failed until the next try arrives; the list refreshes on reload.
