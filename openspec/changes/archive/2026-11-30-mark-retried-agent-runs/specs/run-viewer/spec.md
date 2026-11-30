## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Show the failed and the retried agent runs of a run
The UI SHALL treat the agent runs under one step with the same kind, review focus, file, and batch as the tries of one work item. A failed try is retried when the same work item has a later try. A failed try is failed when it is the last try of its work item. The run page SHALL list the error messages of the failed tries and of the retried tries in two separate lists, the same message counted once. The run page MUST NOT show the list of failed tries when the run has no failed try. The agent run page of a retried try SHALL show that it was retried, the try number of the last try, and whether the last try succeeded.

#### Scenario: A try that stopped at the token limit and then succeeded
- **WHEN** the try 1 of the logic correctness agent of batch 1 has the status `error` with the message `stopped at the token limit`, and its try 2 has no error
- **THEN** the run page lists `stopped at the token limit` as retried, and shows no list of failed tries

#### Scenario: Every try failed
- **WHEN** the tries 1, 2, and 3 of the security agent of batch 1 each have the status `error` with the message `HTTP 429`
- **THEN** the run page lists `HTTP 429` as failed, counted 1 time for the last try, and lists the tries 1 and 2 as retried

#### Scenario: The same focus in another batch
- **WHEN** the try 1 of the security agent of batch 1 failed, and the try 1 of the security agent of batch 2 succeeded
- **THEN** the run page lists the try of batch 1 as failed

#### Scenario: The agent run page of a retried try
- **WHEN** a person opens the agent run page of a retried try 1 whose try 2 succeeded
- **THEN** the page shows that the run was retried, and that try 2 is the last try and succeeded
