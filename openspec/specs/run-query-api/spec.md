## Purpose

Gives the web UI and other clients read access to the stored review runs: the list of runs, one run, the spans of a run, and the full long texts.

## Requirements

### Requirement: Serve the read API on the UI port
The service SHALL serve the read API under `/api` on the UI port. The UI port SHALL be `8080` unless the setting `UI_PORT` names another port. The read API MUST NOT require authentication. The read API MUST NOT change stored data.

#### Scenario: A request to the read API
- **WHEN** a client sends `GET /api/runs` to port `8080` with no credentials
- **THEN** the service answers with status `200` and a JSON body

### Requirement: List runs
`GET /api/runs` SHALL return the run records, newest start time first. The request SHALL accept the optional filters `project`, `mr`, and `state`, and the optional parameters `before` and `limit`. A filter SHALL keep only the runs with that project ID, merge request IID, or state. `before` SHALL keep only the runs that started before that time, in epoch milliseconds. `limit` SHALL default to 50 and MUST NOT be larger than 200. A run whose root span has not arrived SHALL be in the list with the fields that are known.

#### Scenario: Filter by merge request
- **WHEN** a client sends `GET /api/runs?project=10&mr=66`
- **THEN** the body holds only the runs of project `10` and merge request `66`, newest first

#### Scenario: Page through runs
- **WHEN** a client sends `GET /api/runs?limit=2`, and then `GET /api/runs?limit=2&before=<start time of the second run>`
- **THEN** the second answer holds the third and the fourth newest runs

#### Scenario: A limit over the maximum
- **WHEN** a client sends `GET /api/runs?limit=500`
- **THEN** the body holds at most 200 runs

#### Scenario: A run in progress
- **WHEN** a run has the state `running` and no root span
- **THEN** the list holds the run with its trace ID, its state, and its token sums

### Requirement: Return one run
`GET /api/runs/:traceId` SHALL return the run record of that trace. The run record SHALL have the field `toolVersion`, which is the tool version or `null` when the run has none. The service SHALL answer status `404` for a trace ID with no run record. `GET /api/runs` SHALL return the same field in each run record.

#### Scenario: A known run
- **WHEN** a client sends `GET /api/runs/<trace ID of a stored run>`
- **THEN** the body holds the run record

#### Scenario: A run with a tool version
- **WHEN** a client sends `GET /api/runs/<trace ID of a run with the tool version 0.5.2>`
- **THEN** the run record has `toolVersion` with the value `0.5.2`

#### Scenario: A run with no tool version
- **WHEN** a client reads a run that has no tool version, in the list or alone
- **THEN** the run record has `toolVersion` with the value `null`

#### Scenario: An unknown run
- **WHEN** a client sends `GET /api/runs/0123456789abcdef0123456789abcdef` and no run has that trace ID
- **THEN** the service answers with status `404`

### Requirement: Return the spans of a run
`GET /api/runs/:traceId/spans` SHALL return every stored span of the run with its events. For a long text, the answer SHALL hold the reference and the length, and MUST NOT hold the text. The service SHALL answer status `404` for a trace ID with no run record.

#### Scenario: Spans with a long prompt
- **WHEN** a client asks for the spans of a run whose `picr.agent_run` span has a `picr.prompt.user` attribute of 50,000 characters
- **THEN** the answer holds the reference and the length 50,000 for that attribute, and not the text

### Requirement: Return one long text
`GET /api/texts/:id` SHALL return the full long text with that reference as `text/plain; charset=utf-8`. The service SHALL answer status `404` for an unknown reference.

#### Scenario: Read a long prompt
- **WHEN** a client sends `GET /api/texts/<reference of a 50,000-character prompt>`
- **THEN** the body is the full prompt of 50,000 characters

### Requirement: Report the health of the service
`GET /healthz` on the UI port SHALL answer status `200` when the service can read the database, and status `503` when it cannot.

#### Scenario: A healthy service
- **WHEN** a client sends `GET /healthz` and the database can be read
- **THEN** the service answers with status `200`

### Requirement: Return the finding outcomes of a merge request
`GET /api/outcomes?project=<project ID>&mr=<merge request IID>` SHALL return the `review` runs and the `publish` records of that merge request, and one track for each anchor in their outcome events and discussion writes. The service SHALL answer status `400` when `project` or `mr` is missing. The service SHALL join the events and the writes by the anchor. The service SHALL join a write or an event that has only a discussion ID to the anchor that a `picr.discussion.state` or `picr.discussion.judgment` event gives for that discussion ID. The answer SHALL list each write that the service cannot join to an anchor apart from the tracks. Each track SHALL hold the anchor, the file, the line, the severity, the summaries of its findings, the IDs of all its discussions in the order of their first item, the number of notes of a person from the latest `picr.discussion.state` event, its status, and its events and writes in time order with the trace ID of their run. Two findings can have the same anchor. The severity of a track SHALL be the highest severity of the `picr.finding` events of the latest run that has a `picr.finding` event for the anchor. A track without a `picr.finding` event SHALL take the highest severity of its `create` writes. The order of the severities from high to low is `critical`, `high`, `medium`, `low`, `pre_existing`. The status SHALL be:

- `fixed` when a `picr.publish.resolve` write or a `picr.verify_agent.declaration` event with the decision `resolve` exists for the discussion, no later `picr.publish.reopen` write exists, and no later `picr.discussion.state` event has resolved `false`.
- `resolved_by_person` when the latest `picr.discussion.state` event of the discussion has resolved `true`, and the track is not `fixed`.
- `open` when the track has a discussion and is not `fixed` or `resolved_by_person`.
- `not_published` when the track has no discussion, and a `picr.finding` event of a run holds its anchor.
- `dropped` when the track has no discussion and no `picr.finding` event.

The answer SHALL give each long summary or reason as a reference and a length, as the spans of a run do. A merge request with no outcome events and no discussion writes SHALL give an empty list of tracks.

#### Scenario: A finding that became a discussion and was fixed
- **WHEN** run 1 has a `picr.finding` event with the anchor `0123456789abcdef`, a `publish` run creates a discussion with that anchor, run 2 has a `picr.discussion.state` event for the discussion `d1` with that anchor and a `picr.discussion.judgment` event `fixed`, and a later `publish` run has a `picr.publish.resolve` write for `d1`
- **THEN** the track of that anchor has the discussion ID `d1`, the status `fixed`, and the finding, the create write, the state, the judgment, and the resolve write in time order

#### Scenario: A person resolved a discussion
- **WHEN** the latest `picr.discussion.state` event of the discussion `d1` has resolved `true`, and no resolve write or `resolve` decision exists for `d1`
- **THEN** the track of `d1` has the status `resolved_by_person`

#### Scenario: A person answered an open discussion
- **WHEN** the latest `picr.discussion.state` event of the discussion `d1` has resolved `false` and one note of a person
- **THEN** the track of `d1` has the status `open` and one note of a person

#### Scenario: The verifier rejected a finding
- **WHEN** a run has only a `picr.finding.verdict` event `rejected` for the anchor `fedcba9876543210`
- **THEN** the track of that anchor has the status `dropped` and the verdict event with its reason

#### Scenario: A finding that no run published
- **WHEN** a run has a `picr.finding` event with the anchor `0123456789abcdef`, and no `publish` record of the merge request has a write with that anchor
- **THEN** the track of that anchor has the status `not_published`

#### Scenario: Two findings with the same anchor
- **WHEN** a run has a `picr.finding` event with the severity `high` and a `picr.finding` event with the severity `medium`, both with the anchor `a5686bf788fe5ebf`, and a `publish` run replies to the discussions `d1` and `d2` with that anchor
- **THEN** the track of that anchor has the severity `high`, two summaries, and the discussion IDs `d1` and `d2`

#### Scenario: A request without a merge request
- **WHEN** a client sends `GET /api/outcomes?project=10`
- **THEN** the service answers with status `400`
