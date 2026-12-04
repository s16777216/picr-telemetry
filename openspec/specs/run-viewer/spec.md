## Purpose

Lets a team member see the stored review runs in a browser: the list of runs, where the time of one run went, and what each agent read and answered.

## Requirements

### Requirement: Serve the web UI on the UI port
The service SHALL serve the web UI at `/` on the UI port. The web UI MUST NOT require a login.

#### Scenario: Open the UI
- **WHEN** a person opens `http://<VM>:8080/` in a browser
- **THEN** the browser shows the run list with no login page

### Requirement: Show the list of runs
The run list SHALL show one row for each run, newest first. Each row SHALL show the start time, the project ID, the merge request IID, the model, the number of findings, the input and output token sums, the duration, and the state. The run list SHALL let a person filter by project, merge request, and state, and SHALL let a person load older runs. The run list SHALL show a run in the state `running`.

#### Scenario: A run in progress
- **WHEN** a review sends its first spans and its root span has not arrived
- **THEN** the run list shows a row for the run with the state `running`

#### Scenario: Filter by merge request
- **WHEN** a person sets the project filter to `10` and the merge request filter to `66`
- **THEN** the run list shows only the runs of project `10` and merge request `66`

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
