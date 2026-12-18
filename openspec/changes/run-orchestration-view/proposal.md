## Why

The run page shows where the time of a review went, but it does not show how the agents worked together. A person cannot see which agents ran at the same time, which agents waited for a free slot, or how one finding passed each check and why it stayed or went. To answer "why did this bug not appear", a person must read the raw events of many agent runs. The traces already hold the data for most of this.

## What Changes

- Add an orchestration view for each run, with its own address. The run page links to it.
- Show the agent runs on a timeline with one lane for each concurrent slot. A pale part of a bar shows the time that the agent run waited after its step started.
- Add a playback control: play, pause, speed, and a scrub bar. At each point in time, the view shows which agents run or wait, the last tool call of each running agent, and the events up to that time.
- Add a finding journey table: one row for each finding, with its diff line check, verifier verdict, verify agent decision, and final result, each with the reason.
- Use only the data that the traces hold now. Old runs work too. The agent that proposed a finding and the deduplication groups are not in the traces, so the view shows them as "not recorded".
- No change to the ingest, the database, the read API, or `pi-code-review`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `run-viewer`: add the requirements "Show the orchestration of a run", "Play back the orchestration of a run", and "Show the journey of each finding in a run".

## Impact

- Code: `web/src` (a new page, a new module of pure logic with tests, a link on the run page, styles). No new dependency.
- Local `SPEC.md`: `web/SPEC.md` (new files).
- The read API and the stored data do not change. A later change in `pi-code-review` can add the missing records (the proposer of a finding and the deduplication groups). The view then fills those cells without a change of its own design.
