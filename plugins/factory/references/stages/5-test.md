# Stage 5: Test

Goal: an independent check that the build meets the spec, by someone who didn't write it.

Dispatch the `tester` agent as a fresh agent (model size `models.test`) with only paths: `../practices/evidence.md`, `spec.md`, `test-plan.md`, and the branch. Pass paths, not file contents. It never sees the build conversation.

The tester:

1. Uses the gate's result for the full suite instead of rerunning it: `gate-r<N>.md` already proves the configured checks pass on this commit.
2. Runs each test-plan row. Rows with no automated test get one written now, or a recorded manual run with evidence (command output, screenshot).
3. Checks blast radius: runs the regression checks and exercises the key flows the plan names.
4. Writes `work/<id>/test-results.md`: one table row per test-plan ID with `pass` or `fail` in the Result column, and evidence.
5. Replies with one line: `TESTS: <passed>/<total>`.

Any fail goes back to build with the failing rows (`stage <id> build`). That starts a new round. When the tester added tests, commit them and run `gate <id>` before moving on.

**Done when** every test-plan row has a result and evidence. Then `stage <id> review`; the engine refuses it while any row says fail.

## Post-deploy runs

`/factory-test <id> --env <name>` runs only the **Post-deploy checks** section against that environment's URL, read-mostly, and appends results under a dated heading.
