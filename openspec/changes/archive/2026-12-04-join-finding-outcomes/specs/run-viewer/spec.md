## ADDED Requirements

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
