## 1. Logic

- [x] 1.1 Create `web/src/orchestration.ts` with the types of an agent run view (kind, label, try, start, end, wait start, status, tool calls).
- [x] 1.2 Add the function that builds the agent run views from the spans and the steps.
- [x] 1.3 Add the lane assignment: sort by start time, use the lowest free lane. Return the number of lanes.
- [x] 1.4 Add `stateAt`: the waiting runs, the running runs, the latest tool call of each running run, and the events up to a time, newest first.
- [x] 1.5 Add the finding rows: join the verdict, verify agent, and final events by the anchor and the summary, and add the dropped rows.
- [x] 1.6 Add the step counts (findings before and after) for the table header.

## 2. Tests

- [x] 2.1 Add `web/src/orchestration.test.ts`: lanes for 3 overlapping runs and a later fourth run.
- [x] 2.2 Test the wait of an agent run and an agent run with no end time.
- [x] 2.3 Test `stateAt` for a time in the middle, for the time 0, for the end, and for a time that goes back.
- [x] 2.4 Test the finding rows: a kept finding, a rejected finding, a dropped finding, and two findings with the same anchor.
- [x] 2.5 Test a run that has no finding events.

## 3. Page

- [x] 3.1 Create `web/src/OrchestrationPage.tsx`: the lanes with the bars, the queue area with the striped wait bars, the labels, and the links to the agent run page.
- [x] 3.2 Add the playback controls (play, pause, speed 1, 5, 10, 30, scrub bar), the cursor, and the panel for the running agents and their latest tool calls.
- [x] 3.3 Add the event list up to the cursor, and the finding journey table with the rows that open to the full reasons.
- [x] 3.4 Show "not recorded" in the columns for the proposing agent and the deduplication, and the note that the lanes are derived.
- [x] 3.5 Add the route `#/runs/:traceId/orchestration` in `main.tsx` and the link on the run page.
- [x] 3.6 Add the styles for light and dark, with the same colors for the agent kinds in the bars and the legend.

## 4. Check

- [x] 4.1 Run the build, the tests, the lint, and the format check as `openspec/VERIFY.md` says.
- [x] 4.2 Open the view in a browser on a real run (16 agent runs) and on a run with a failed agent run. Check the lanes, the playback, and the table by a screenshot. Do not use the production server.
