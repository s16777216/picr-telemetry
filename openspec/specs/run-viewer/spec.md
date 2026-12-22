## Purpose

Lets a team member see the stored review runs in a browser: the list of runs, where the time of one run went, and what each agent read and answered.

## Requirements

### Requirement: Serve the web UI on the UI port
The service SHALL serve the web UI at `/` on the UI port. The web UI MUST NOT require a login.

#### Scenario: Open the UI
- **WHEN** a person opens `http://<VM>:8080/` in a browser
- **THEN** the browser shows the run list with no login page

### Requirement: Show the list of runs
The run list SHALL show one row for each run, newest first. Each row SHALL show the start time, the project ID, the merge request IID, the model, the tool version, the number of findings, the input and output token sums, the duration, and the state. The run list SHALL let a person filter by project, merge request, and state, and SHALL let a person load older runs. The run list SHALL show a run in the state `running`. The run list SHALL show a dash for a run that has no tool version.

#### Scenario: A run in progress
- **WHEN** a review sends its first spans and its root span has not arrived
- **THEN** the run list shows a row for the run with the state `running`

#### Scenario: Filter by merge request
- **WHEN** a person sets the project filter to `10` and the merge request filter to `66`
- **THEN** the run list shows only the runs of project `10` and merge request `66`

#### Scenario: The tool version in the list
- **WHEN** the list holds a run with the tool version `0.5.2` and a run with no tool version
- **THEN** the first row shows `0.5.2` and the second row shows a dash

### Requirement: Show the timeline of a run
The run page SHALL show the spans of the run as a timeline: the steps under the root span, the agent runs under each step, and the model requests and tool calls under each agent run. Each bar SHALL start and end at the times of its span on one time scale. The page SHALL mark each span with the status `error` as an error, except a retried agent run. The page SHALL mark a retried agent run as retried, in a color different from an error. A person SHALL be able to expand and collapse each span that has children. The page SHALL show the number of findings before and after each step that has these values.

#### Scenario: Open a run
- **WHEN** a person opens a run with 6 step spans
- **THEN** the page shows the 6 steps under the root span, each with a bar on the time scale

#### Scenario: A failed agent run
- **WHEN** the run has an agent run span with the status `error`, and it is the last try of its work item
- **THEN** the page marks that span as an error

#### Scenario: A retried agent run
- **WHEN** the run has an agent run span with the status `error`, and its work item has a later try
- **THEN** the page marks that span as retried and not as an error

### Requirement: Show the details of an agent run
The agent run page SHALL show the kind, the review focus or the file, the batch, the try number, the system prompt, the user prompt, each response of the model in order, and each tool call with its tool name, its path, its result, and its error state. The page SHALL load a long text only when the person opens it. The page SHALL show when a text was cut by the client and its full length.

#### Scenario: Open an agent run
- **WHEN** a person opens an agent run with 3 model responses and 2 `get_file_content` calls
- **THEN** the page shows the 3 responses in order and the 2 tool calls with their paths and results

#### Scenario: A blocked tool call
- **WHEN** an agent run has a `get_file_content` call that returned an error
- **THEN** the page shows that call as an error with its result text

#### Scenario: A text cut by the client
- **WHEN** the user prompt of an agent run has `picr.prompt.user.truncated` set to `true` and `picr.prompt.user.length` set to 150,000
- **THEN** the page shows that the prompt was cut and that its full length was 150,000 characters

### Requirement: Link to a run or an agent run
Each run page and each agent run page SHALL have its own address. Opening the address SHALL show that page.

#### Scenario: Share a run
- **WHEN** a person copies the address of a run page and another person opens it
- **THEN** the browser of the other person shows the same run page

### Requirement: Show the failed agent runs of a run
The UI SHALL treat the agent runs under one step with the same kind, review focus, file, and batch as the tries of one work item. A failed try is retried when the same work item has a later try. A failed try is failed when it is the last try of its work item. The run page SHALL list the error messages of the failed tries, the same message counted once. The run page MUST NOT list a retried try. The run page MUST NOT show the list when the run has no failed try. The agent run page of a retried try SHALL show that it was retried, the try number of the last try, and whether the last try succeeded.

#### Scenario: A try that stopped at the token limit and then succeeded
- **WHEN** the try 1 of the logic correctness agent of batch 1 has the status `error` with the message `stopped at the token limit`, and its try 2 has no error
- **THEN** the run page shows no list of failed tries

#### Scenario: Every try failed
- **WHEN** the tries 1, 2, and 3 of the security agent of batch 1 each have the status `error` with the message `HTTP 429`
- **THEN** the run page lists `HTTP 429` as failed, counted 1 time for the last try, and the timeline marks the tries 1 and 2 as retried

#### Scenario: The same focus in another batch
- **WHEN** the try 1 of the security agent of batch 1 failed, and the try 1 of the security agent of batch 2 succeeded
- **THEN** the run page lists the try of batch 1 as failed

#### Scenario: The agent run page of a retried try
- **WHEN** a person opens the agent run page of a retried try 1 whose try 2 succeeded
- **THEN** the page shows that the run was retried, and that try 2 is the last try and succeeded

### Requirement: Show the finding outcomes of a merge request
The merge request page SHALL show the number of tracks for each status, and one row for each track with its status, its severity, its file and line, its latest summary, the IDs of its discussions, and its number of notes of a person. A person SHALL be able to filter the rows by status. A person SHALL be able to open a row and see its events and writes in time order, each with its kind, its verdict, judgment, or decision, its reason, and a link to its run. The page SHALL load a long text only when the person opens it. Each row of the run list and the run page SHALL link to the merge request page of their run when the run has a project ID and a merge request IID. The merge request page SHALL have its own address.

#### Scenario: Open the outcomes of a merge request
- **WHEN** a person opens the merge request page of project `10` and merge request `66`, which has 3 tracks `open` and 2 tracks `fixed`
- **THEN** the page shows 3 for `open`, 2 for `fixed`, and 5 rows

#### Scenario: Open a track
- **WHEN** a person opens the row of a track with a finding, a create write, and a judgment `not_fixed`
- **THEN** the page shows the three items in time order, with the reason of the judgment and a link to the run of each item

#### Scenario: Go from a run to its merge request
- **WHEN** a person opens a run of project `10` and merge request `66`, and follows the link to the merge request
- **THEN** the browser shows the merge request page of project `10` and merge request `66`

#### Scenario: A merge request with no outcomes
- **WHEN** a person opens the merge request page of a merge request whose runs have no outcome events
- **THEN** the page says that the runs of this merge request have no finding outcomes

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
The orchestration view SHALL show a table with one row for each finding that the run proposes. The columns SHALL be the review focus that proposed the finding, the diff line check, the deduplication, the verification, the verify agent, and the final result. A finding that the diff line check dropped (the event `picr.finding.dropped`) SHALL have a row with the file, the line, the drop reason, and the review focus when the event has `picr.focus`, and no other column. The view SHALL join the events `picr.finding.deduplicated`, `picr.finding.verdict`, `picr.verify_agent.finding`, and `picr.finding` by the anchor and the summary. The review focus column SHALL show `picr.focus` of the event `picr.finding.deduplicated` of the finding. The deduplication column SHALL show the outcome `picr.dedup.outcome`. For a finding in a group, the column SHALL also show the group number `picr.dedup.group`. For a `kept` finding, the column SHALL also show the corroboration `picr.corroboration`. A `merged` finding SHALL show no later result, and its row SHALL look the same as the row of a dropped finding. The verification column SHALL show the verdict and its reason. The verify agent column SHALL show the decision, the discussion it relates to, and its reason. The final column SHALL show the severity and the confidence. A person SHALL be able to open a row to read the full reasons. A column that shows data of an event SHALL show the data only when the playback time has reached the event. When the run has no event `picr.finding.deduplicated`, the deduplication column SHALL show "not recorded" for each row. When the run has no event with `picr.focus`, the review focus column SHALL show "not recorded" for each row. The table header SHALL show the number of findings before and after each step that has these values.

#### Scenario: A finding that stays
- **WHEN** a finding has a verdict `confirmed`, a verify agent decision `keep`, and a final event with the severity `high`
- **THEN** its row shows the three results in the columns for verification, verify agent, and final result

#### Scenario: A finding that a verifier rejected
- **WHEN** a finding has a verdict `rejected` and no `picr.finding` event
- **THEN** its row shows the verdict and the reason, and the verify agent and final columns are empty

#### Scenario: A finding dropped by the diff line check
- **WHEN** the run has a `picr.finding.dropped` event for `src/a.ts` line 144 with the reason `file_not_changed` and `picr.focus` with the value `security`
- **THEN** the table has a row for `src/a.ts` line 144 that shows the reason and the review focus `security`, and no other column

#### Scenario: Two findings with the same anchor
- **WHEN** two findings have the same anchor and different summaries
- **THEN** the table has two rows, and each row shows only the events with its own summary

#### Scenario: The review focus that proposed a finding
- **WHEN** a finding has a `picr.finding.deduplicated` event with `picr.focus` with the value `logic`
- **THEN** the review focus column of its row shows `logic`

#### Scenario: A finding that is single in the deduplication
- **WHEN** a finding has a `picr.finding.deduplicated` event with the outcome `single` and no group number
- **THEN** the deduplication column of its row shows `single` and no group number

#### Scenario: Two review focuses report one problem
- **WHEN** two findings have `picr.finding.deduplicated` events with the same group number, the first with the outcome `kept` and `picr.corroboration` 2, the second with the outcome `merged`
- **THEN** both rows show the group number, the `kept` row shows the corroboration 2, and the `merged` row looks the same as a dropped row and has no verification, verify agent, or final result

#### Scenario: The playback has not reached the deduplication
- **WHEN** the playback time is before the time of a `picr.finding.deduplicated` event
- **THEN** the deduplication column of that row is empty

#### Scenario: Not recorded data
- **WHEN** a person opens the table for a run that has no event `picr.finding.deduplicated` and no event with `picr.focus`
- **THEN** the columns for the review focus and the deduplication show "not recorded"

#### Scenario: A run with no finding events
- **WHEN** a run has none of these events
- **THEN** the view says that the run has no findings, and the lanes and the playback still work

### Requirement: Show the tool version of a run
The run page and the orchestration page SHALL show the tool version of the run next to the model. A run with no tool version SHALL show a dash on the run page and no version on the orchestration page.

#### Scenario: A run with a tool version
- **WHEN** a person opens the run page of a run with the tool version `0.5.2`
- **THEN** the page shows `0.5.2` next to the model

#### Scenario: A run with no tool version
- **WHEN** a person opens the run page of a run with no tool version
- **THEN** the page shows a dash for the tool version
