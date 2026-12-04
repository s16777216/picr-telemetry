## ADDED Requirements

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
