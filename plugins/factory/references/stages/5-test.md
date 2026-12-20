# Stage 5: Test

Goal: an independent check that the build meets the spec, by someone who didn't write it.

Dispatch the `tester` agent with the path to `../practices/evidence.md` and only: `spec.md`, `test-plan.md`, the knowledge files, and the branch. It never sees the build conversation.

The tester:

1. Runs the full test suite and the e2e suite.
2. Runs each test-plan row. Rows with no automated test get one written now, or a recorded manual run with evidence (command output, screenshot).
3. Checks blast radius: runs the regression checks and exercises the key flows the plan names.
4. Writes `work/<id>/test-results.md`: one row per test-plan ID with pass or fail and evidence.

Any fail goes back to build with the failing rows. That counts toward the review round limit.

**Done when** every test-plan row has a result and evidence. Then `stage <id> review`.

## Post-deploy runs

`/factory-test <id> --env <name>` runs only the **Post-deploy checks** section against that environment's URL, read-mostly, and appends results under a dated heading.
