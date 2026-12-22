## MODIFIED Requirements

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
