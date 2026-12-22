## MODIFIED Requirements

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
