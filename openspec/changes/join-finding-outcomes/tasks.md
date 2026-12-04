## 1. Ingest

- [ ] 1.1 Read the `links` of each span in `src/ingest/parse.ts`. Verify with a parse test of a span with one link.
- [ ] 1.2 Add migration 2 to `src/db/database.ts`: the tables `publish_runs` and `publish_writes`, and drop `ignored_traces`. Verify with a test that opens a version 1 database and finds version 2 with its runs kept.
- [ ] 1.3 Keep the `publish` record and the discussion writes in `src/ingest/store.ts`, and drop the other spans of a `publish` trace. Verify with store tests for the six scenarios of "Keep the discussion writes of publish runs".
- [ ] 1.4 Delete the old `publish` records and their writes in `src/sweep.ts`, and remove the ignored trace IDs. Verify with a sweep test for "A publish record older than the retention period".
- [ ] 1.5 Add a `publish` trace with discussion writes and a `review` trace with outcome events to `src/testing/fixtures.ts`, in the shape that pi-code-review sends.

## 2. Read API

- [ ] 2.1 Add `joinOutcomes` to `src/api/outcomes.ts`. Verify with tests for each status, the join by discussion ID, the unmatched writes, and two findings with one anchor.
- [ ] 2.2 Add `GET /api/outcomes` to `src/api/routes.ts`. Verify with route tests for the six scenarios of "Return the finding outcomes of a merge request".

## 3. Web UI

- [ ] 3.1 Add the types, the route `#/mr/<project>/<mr>`, and the API call to `web/src/model.ts`, `web/src/main.tsx`, and `web/src/api.ts`. Verify with a test of the route parser.
- [ ] 3.2 Add `web/src/MergeRequestPage.tsx` with the status counts, the filter, the rows, and the items of a row. Verify in a browser with seeded data.
- [ ] 3.3 Link the merge request from the run list and the run page. Verify in a browser.

## 4. Check

- [ ] 4.1 Send a real `review` trace and a real `publish` trace from pi-code-review to a local service, and open the merge request page. Ask the user before a `publish` run writes to GitLab.
- [ ] 4.2 Run `npm run build`, `npm test`, `npm run lint`, and `npm run format:check`. Verify that all pass.
- [ ] 4.3 Run `openspec-sync-specs` for `trace-ingest`, `run-query-api`, `run-viewer`, and the three `SPEC.md` files. Ask the user to approve each `SPEC.md` change first.
