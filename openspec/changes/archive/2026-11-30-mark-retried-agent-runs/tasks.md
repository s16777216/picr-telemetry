## 1. Model

- [x] 1.1 Add `tryOutcomes(spans)` to `web/src/model.ts`. Verify with tests for the four scenarios of "Show the failed and the retried agent runs of a run".
- [x] 1.2 Change `agentRunErrors(spans)` to return `{ failed, retried }`, each with the messages counted once. Verify with tests: a run with only retried tries has an empty `failed` list.

## 2. Pages

- [x] 2.1 Show the failed list only when it is not empty, and the retried list in a warning box, on the run page. Verify in a browser with the real run of 2026-11-30, which has one retried try and no failed try.
- [x] 2.2 Mark a retried span as "已重試" in the warning color in the timeline. Verify in the same browser check.
- [x] 2.3 Show the try number and the result of the last try on the agent run page of a retried try. Verify in a browser.

## 3. Check

- [x] 3.1 Run `npm run build`, `npm test`, `npm run lint`, and `npm run format:check`. Verify that all pass.
- [x] 3.2 Run `openspec-sync-specs` for `run-viewer` and `web/SPEC.md`. Ask the user to approve the `SPEC.md` change first.
