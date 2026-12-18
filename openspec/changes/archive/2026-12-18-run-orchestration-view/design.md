## Context

See `proposal.md` for the reason. The web UI in `web/src` reads the read API only. `GET /api/runs/:traceId/spans` already returns every span with its events, so the new view needs no change in the service. `web/src/model.ts` holds the pure logic that `node:test` tests (`buildTree`, `timeScale`, `barPosition`). The hash router in `main.tsx` shows one page for each address.

Measured on real runs (16 agent runs, 3 concurrent slots): the agent run span starts after the agent gets a slot, so the queue wait and the slot number are not recorded. The finding events (`picr.finding.verdict`, `picr.verify_agent.finding`, `picr.finding`) carry the anchor and the summary. The event `picr.finding.dropped` carries the file and the line only. The deduplication step records only the number of findings before and after. The tool call span of `submit_review` holds no arguments, so the proposer of a finding is not known.

## Goals / Non-Goals

**Goals:**
- A person sees how the agents of one run overlap, wait, and read files, and can replay that.
- A person sees the path of each finding through the checks, with the reasons.
- Old runs work, with no new data.

**Non-Goals:**
- A change in `pi-code-review`. The proposer of a finding and the deduplication groups are a later change.
- A 3D view, a live view of a run in progress, or a new read API.
- A chart library. The view uses HTML and CSS only.

## Decisions

### Decision 1: One new page and one new module of pure logic

The page `OrchestrationPage.tsx` has the address `#/runs/:traceId/orchestration`, and the run page links to it. The logic is in `web/src/orchestration.ts` with no DOM, so `node:test` tests it: lane assignment, the state at a time, and the finding rows. The page only draws. This is the same split as `model.ts` and `RunPage.tsx`.

Alternative: a tab inside the run page. A separate address is easier to share, and it keeps `RunPage.tsx` small.

### Decision 2: Lanes come from the times, by a greedy rule

Sort the agent runs by start time. Put each run on the lowest lane whose last run has ended. The number of lanes is then the highest number of runs that overlap. The result is an estimate of the real slots, and the view says so. A start or end that equals another counts as no overlap.

Alternative: record the slot in `pi-code-review`. It gives exact numbers but needs a change in another repo, and old runs would have none.

### Decision 3: The wait is the start of the agent run minus the start of its step

The span of a step starts when the step starts. All agent runs of the step are queued at that time. The wait of a run is its own start minus the step start. This is exact for the steps where all runs queue at once, and it is a good estimate for the rest. The queue area above the lanes shows it as striped bars, one row for each run that waits at the same time. A pale part inside the lane would cover the bar of another run on the same lane.

### Decision 4: The state at a time is a pure function of the time

`stateAt(model, timeMs)` returns the waiting runs, the running runs, the latest tool call of each running run (by the start time of the tool call span), and the events up to that time. The page keeps one number, the cursor time. Playback is a timer that adds `speed × elapsed real time` to the cursor. Scrubbing sets the number. There is no hidden state, so going back works.

### Decision 5: The journey joins events by the anchor and the summary

Two findings can have the same anchor, so the key is the anchor and the summary. The dropped events have no anchor, so they make their own rows, keyed by file and line. A row stage that has no event stays empty. Event times inside a step are the time of the step end, so a person sees the verdicts of one step at the same second. This is a property of the data, and the view does not hide it.

### Decision 6: Playback does not start on its own

The view starts paused at the start of the run. Motion starts only when a person presses play. The lanes have a text equivalent: the event list and the table show the same facts without motion.

## Risks / Trade-offs

- [The estimated lanes differ from the real slots] → The view labels them as derived. The count equals the real limit when all slots were busy.
- [A summary that changed between steps breaks the join] → The row stays as separate partial rows. The tests use real event samples to check that the summaries match today.
- [A run with thousands of spans makes the page slow] → The view draws one bar for each agent run, not for each tool call. A run has tens of agent runs.
- [The "not recorded" columns look unfinished] → They show the exact reason, and they fill in without a design change when `pi-code-review` records the data.

## Migration Plan

No migration. The change is only in the web UI. To roll back, revert the change.

## Open Questions

- Which tab or link text fits best on the run page? This does not change the specs.

## Pending local documentation

- `web/SPEC.md`: the capability `run-viewer` (the files `OrchestrationPage.tsx` and `orchestration.ts`). `openspec-sync-specs` updates it after the user approves.
