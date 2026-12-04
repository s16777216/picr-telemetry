## ADDED Requirements

### Requirement: Keep the discussion writes of publish runs
The service SHALL treat a trace as a `publish` trace when a request holds a root span named `picr.publish` or a span whose name starts with `picr.publish.`, or when the service already holds a `publish` record for the trace. For a `publish` trace, the service SHALL keep one `publish` record with the trace ID, and SHALL delete each span, event, long text, and run record that it stored for that trace before. The service SHALL keep one discussion write for each span named `picr.publish.create_discussion`, `picr.publish.reply`, `picr.publish.resolve`, or `picr.publish.reopen`. A discussion write SHALL hold the action, the time, the status, and the values of `picr.discussion_id`, `picr.anchor`, `picr.severity`, `picr.file`, `picr.line`, and `picr.end_line` that the span has. The service MUST NOT store any other span of a `publish` trace. When the root span arrives, the service SHALL set the project ID and the merge request IID of the record from its `picr.source.*` attributes, the start time and the end time from the span, and the trace ID of the `review` run from the first link of the span. The service SHALL keep a discussion write once when its span arrives again. The service SHALL answer a request with a `publish` trace as a stored request.

#### Scenario: A publish run creates a discussion
- **WHEN** a request holds a `picr.publish` root span for project `10` and merge request `66`, and a `picr.publish.create_discussion` span with the anchor `0123456789abcdef` and the severity `high`
- **THEN** the service answers with status `200`, keeps one `publish` record for project `10` and merge request `66`, and keeps one discussion write `create` with that anchor and that severity

#### Scenario: The other spans of a publish trace
- **WHEN** a request holds a `picr.publish` root span, a `picr.host_request` span, and a `picr.publish.status_comment` span of one trace
- **THEN** the database holds no span, event, or run record of that trace

#### Scenario: A host request arrives before the publish root
- **WHEN** a first request holds a `picr.host_request` span of a trace, and a second request holds the `picr.publish` root span of the same trace
- **THEN** after the second request the database holds no span and no run record of that trace, and holds a `publish` record for it

#### Scenario: A span after the publish root
- **WHEN** a request holds a `picr.host_request` span of a trace that has a `publish` record
- **THEN** the service stores no span of that trace

#### Scenario: The link to the review trace
- **WHEN** the `picr.publish` root span has a link to the trace `0123456789abcdef0123456789abcdef`
- **THEN** the `publish` record holds that trace ID as the trace of its `review` run

#### Scenario: A discussion write arrives again
- **WHEN** the same `picr.publish.reply` span arrives two times
- **THEN** the database holds one discussion write for that span

## MODIFIED Requirements

### Requirement: Delete old data
The service SHALL delete each run whose last span arrived more than the retention period ago, with all its spans, events, and long texts. The service SHALL delete each `publish` record whose last span arrived more than the retention period ago, with all its discussion writes. The retention period SHALL be 90 days unless the setting `RETENTION_DAYS` names another number of days. The service SHALL run the deletion when it starts and then once every 24 hours.

#### Scenario: A run older than the retention period
- **WHEN** the retention period is 90 days, and the last span of a run arrived 91 days ago
- **THEN** after the next deletion the database holds no run record, span, event, or long text of that run

#### Scenario: A run inside the retention period
- **WHEN** the retention period is 90 days, and the last span of a run arrived 89 days ago
- **THEN** the deletion keeps the run and all its data

#### Scenario: A publish record older than the retention period
- **WHEN** the retention period is 90 days, and the last span of a `publish` trace arrived 91 days ago
- **THEN** after the next deletion the database holds no `publish` record and no discussion write of that trace

## REMOVED Requirements

### Requirement: Drop the traces of publish runs
**Reason**: The service now keeps the discussion writes of `publish` runs to join them to the findings.
**Migration**: See "Keep the discussion writes of publish runs". The `publish` record of a trace replaces its ignored trace ID.
