# web

## Purpose

The web UI that the UI server serves at `/`: the run list, the run timeline, the orchestration view of a run, the agent run page, and the merge request page. It reads only the read API.

## Contents

- `index.html`: the page entry.
- `src/main.tsx`: the hash router.
- `src/RunsPage.tsx`, `src/RunPage.tsx`, `src/OrchestrationPage.tsx`, `src/AgentPage.tsx`, `src/MergeRequestPage.tsx`: the five pages.
- `src/orchestration.ts`: the pure logic of the orchestration view (lanes, queue, the state at a time, the journey of each finding).
- `src/model.ts`: the data types and the pure logic of the timeline (tree, time scale, routes, the outcome of each try, error grouping, finding track labels and counts).
- `src/api.ts`: the client of the read API.
- `src/styles.css`: the styles, with light and dark themes.

## Capabilities

- `run-viewer`: `openspec/specs/run-viewer/spec.md`
