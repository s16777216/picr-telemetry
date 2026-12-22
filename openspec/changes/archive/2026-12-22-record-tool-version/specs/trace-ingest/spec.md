## MODIFIED Requirements

### Requirement: Keep a record of each review run
The service SHALL create a run record for a trace when the first span of the trace arrives, with the state `running`. When the root span named `picr.review` arrives, the service SHALL set the project ID, the merge request IID, and the head commit from its `picr.source.*` and `picr.snapshot.headSha` attributes, the model from `picr.model`, the number of findings from `picr.result.findings`, and the start time and the end time from the span. The service SHALL set the state to `done`, or to `error` when the root span has the status `error`. The service SHALL keep the sum of `usage.input`, the sum of `usage.output`, and the sum of `cost.total` of the `picr.model_request` spans of the run. The service SHALL record the time of the last span that arrived for the run. When a request of the trace has the resource attribute `service.version` as a string, the service SHALL keep it in the run record as the tool version, if the run record has no tool version yet. A request with no such attribute SHALL leave the tool version as it is.

#### Scenario: A run in progress
- **WHEN** the first request of a trace holds 50 `picr.model_request` spans and no root span
- **THEN** the run record has the state `running` and the token sums of those 50 spans

#### Scenario: The root span arrives
- **WHEN** a request holds a `picr.review` span with `picr.source.projectId` `10`, `picr.source.mergeRequestIid` `66`, and `picr.result.findings` `54`
- **THEN** the run record has the project ID `10`, the merge request IID `66`, 54 findings, and the state `done`

#### Scenario: A failed review
- **WHEN** the `picr.review` root span has the status `error`
- **THEN** the run record has the state `error`

#### Scenario: A model request span arrives again
- **WHEN** the same `picr.model_request` span arrives two times
- **THEN** the token sums of the run count that span once

#### Scenario: The request has a tool version
- **WHEN** a request has the resource attribute `service.version` with the value `0.5.2`
- **THEN** the run record of its trace has the tool version `0.5.2`

#### Scenario: A later request has no tool version
- **WHEN** a trace has a tool version and a later request of the trace has no `service.version`
- **THEN** the run record keeps the tool version

#### Scenario: A run from before the tool version
- **WHEN** a run record exists from before the service kept the tool version
- **THEN** the tool version of the run record is empty
