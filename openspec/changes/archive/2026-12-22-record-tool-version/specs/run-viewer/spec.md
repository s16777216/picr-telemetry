## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Show the tool version of a run
The run page and the orchestration page SHALL show the tool version of the run next to the model. A run with no tool version SHALL show a dash on the run page and no version on the orchestration page.

#### Scenario: A run with a tool version
- **WHEN** a person opens the run page of a run with the tool version `0.5.2`
- **THEN** the page shows `0.5.2` next to the model

#### Scenario: A run with no tool version
- **WHEN** a person opens the run page of a run with no tool version
- **THEN** the page shows a dash for the tool version
