## 1. Model

- [x] 1.1 Add `picr.finding.deduplicated` to `EVENT_NAMES`. Add the fields `focus`, `outcome`, `group`, and `corroboration` to `EventView`, and read them in `toEvent`.
- [x] 1.2 Add the field `dedup` to `FindingRow`. Add `hasFocus` and `hasDedup` to `Orchestration`.
- [x] 1.3 Change `buildFindingRows` so that a deduplication event makes a row, and a later event joins the first row of its key that is not `merged`.
- [x] 1.4 Add a function that gives the other focuses of the group of a `kept` row.

## 2. Page

- [x] 2.1 Show the review focus in the cell "誰提出" and the outcome, group, and corroboration in the cell "去重". Follow the playback time.
- [x] 2.2 Show "未記錄" only when the run has no such data. Dim a `merged` row.
- [x] 2.3 Add a style for a new pill only if the existing pills are not enough.

## 3. Tests

- [x] 3.1 Test the join of a `single` finding, a group of two findings, and two findings with the same anchor and summary.
- [x] 3.2 Test the flags `hasFocus` and `hasDedup`, and a dropped finding with `picr.focus`.
- [x] 3.3 Test an old run: the rows are the same as before this change.

## 4. Check

- [x] 4.1 Run build, tests, lint, and format check.
- [x] 4.2 Drive the page with a fake run that has the new events, and look at the table.
