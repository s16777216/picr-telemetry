## ADDED Requirements

### Requirement: Show the orchestration of a run
The run page SHALL link to the orchestration view of the run. The orchestration view SHALL have its own address. The view SHALL show each `picr.agent_run` span as a bar on a lane, on the same time scale as the run timeline. The view SHALL put the agent runs in as few lanes as possible so that no two bars on one lane overlap in time. The view SHALL show the number of lanes as the highest number of agent runs that ran at the same time. The view SHALL show a queue area above the lanes. For each agent run that waited, the queue area SHALL show a striped bar from the start of its parent step to its own start, with the kind and the review focus or the file. The queue area SHALL put the bars in as few rows as possible so that no two bars on one row overlap in time, and so the number of rows shows the number of agent runs that waited at the same time. Each bar SHALL show the kind and the review focus or the file, and SHALL mark the retried and failed runs as the run timeline does. A person SHALL be able to open the agent run page from a bar. The view SHALL say that the lanes are derived from the times and are not recorded.

#### Scenario: Three agents in parallel
- **WHEN** a run has 3 agent runs that overlap in time and a fourth agent run that starts after the first one ends
- **THEN** the view shows 3 lanes, and the fourth bar is on the lane of the first agent run

#### Scenario: An agent run that waited
- **WHEN** an agent run starts 40 seconds after the start of its step
- **THEN** the queue area shows a striped bar of 40 seconds for that agent run, and its bar on a lane starts at the end of the striped bar

#### Scenario: Four agent runs wait at the same time
- **WHEN** 4 agent runs of one step wait together for 30 seconds
- **THEN** the queue area shows 4 rows, one striped bar in each row

#### Scenario: Open an agent run from a bar
- **WHEN** a person selects the bar of an agent run
- **THEN** the browser shows the agent run page of that agent run

#### Scenario: A run in progress
- **WHEN** a run has not ended and an agent run has no end time
- **THEN** the view draws that bar up to the latest time of the run

### Requirement: Play back the orchestration of a run
The orchestration view SHALL have a play button, a pause button, a speed choice, and a scrub bar. The view SHALL start paused at the start of the run. The speed choices SHALL include 1, 5, 10, and 30 times real time. At each time, the view SHALL show a cursor on the lanes, the agent runs that wait, the agent runs that run, the latest tool call of each running agent with its tool name and path, and a list of the events with a time up to the cursor, newest first. The list SHALL include the events `picr.finding.dropped`, `picr.finding.verdict`, `picr.verify_agent.finding`, `picr.discussion.judgment`, and `picr.finding`. The view MUST NOT start playing on its own. The state at a time MUST depend only on that time, so a person can move the scrub bar in both directions.

#### Scenario: Scrub to a time
- **WHEN** a person moves the scrub bar to the second 100 of a run
- **THEN** the view shows the agent runs that run or wait at that second, the latest tool call of each running agent, and only the events with a time up to that second

#### Scenario: Play at 10 times speed
- **WHEN** a person selects the speed 10 and presses play
- **THEN** the cursor moves 10 seconds of run time for each second of real time, and stops at the end of the run

#### Scenario: Go back in time
- **WHEN** the cursor is at the second 200 and a person moves it to the second 50
- **THEN** the list has none of the events with a time after the second 50

### Requirement: Show the journey of each finding in a run
The orchestration view SHALL show a table with one row for each finding that the run proposes. The columns SHALL be the diff line check, the deduplication, the verification, the verify agent, and the final result. A finding that the diff line check dropped (the event `picr.finding.dropped`) SHALL have a row with the file, the line, and the drop reason, and no other column. The view SHALL join the events `picr.finding.verdict`, `picr.verify_agent.finding`, and `picr.finding` by the anchor and the summary. The verification column SHALL show the verdict and its reason. The verify agent column SHALL show the decision, the discussion it relates to, and its reason. The final column SHALL show the severity and the confidence. A person SHALL be able to open a row to read the full reasons. The deduplication column and the agent that proposed the finding are not in the traces, so the view SHALL show them as "not recorded". The table header SHALL show the number of findings before and after each step that has these values.

#### Scenario: A finding that stays
- **WHEN** a finding has a verdict `confirmed`, a verify agent decision `keep`, and a final event with the severity `high`
- **THEN** its row shows the three results in the columns for verification, verify agent, and final result

#### Scenario: A finding that a verifier rejected
- **WHEN** a finding has a verdict `rejected` and no `picr.finding` event
- **THEN** its row shows the verdict and the reason, and the verify agent and final columns are empty

#### Scenario: A finding dropped by the diff line check
- **WHEN** the run has a `picr.finding.dropped` event for `src/a.ts` line 144 with the reason `file_not_changed`
- **THEN** the table has a row for `src/a.ts` line 144 that shows the reason, and no other column

#### Scenario: Two findings with the same anchor
- **WHEN** two findings have the same anchor and different summaries
- **THEN** the table has two rows, and each row shows only the events with its own summary

#### Scenario: Not recorded data
- **WHEN** a person opens the table for any run
- **THEN** the columns for the proposing agent and the deduplication show "not recorded"

#### Scenario: A run with no finding events
- **WHEN** a run has none of these events
- **THEN** the view says that the run has no findings, and the lanes and the playback still work
