# Stage 5: Test

Goal: an independent check that the build meets the spec, by someone who didn't write it.

Dispatch the `tester` agent as a fresh agent (model size `models.test`) with only paths: `../practices/evidence.md`, `spec.md`, `test-plan.md`, the engine (`<plugin-root>/scripts/factory.mjs`), and the branch. Pass paths, not file contents. It never sees the build conversation.

The tester:

1. Uses the gate's result for the full suite instead of rerunning it: `gate-r<N>.md` already proves the configured checks pass on this commit.
2. Reads `scope <id>`. In round 1 it runs every row. In a rework round it reruns the failed rows and every row that covers a file the rework changed, and carries the other rows over from the last round's results, marked "carried from round N".
3. Runs each row in scope. Rows with no automated test get one written now, or a recorded manual run with evidence (command output, screenshot).
4. Gives each row one result:
   - `pass`;
   - `fail`: an `AC` or `regression` row that fails, or an `edge` row whose failure is critical or high (data loss, a security hole, a broken main path);
   - `pre-existing`: a `regression` or `edge` row that also fails on the base branch. Check it there before writing `fail`;
   - `open`: an `edge` row that fails in a medium or low way (cosmetic, an unlikely input). Note the severity.
5. Writes `work/<id>/test-results.md`: one table row per test-plan ID with the result in the Result column, and evidence.
6. Replies with one line: `TESTS: <passed>/<total>`.

Only `fail` rows go back to build (`stage <id> build`), which starts a rework round scoped to them. `pre-existing` and `open` rows go in the explainer under **Left open** and in `work/backlog.md`. When the tester added tests, commit them and run `gate <id>` before moving on.

**Done when** every test-plan row has a result and evidence. Then `stage <id> review`; the engine refuses it while any row says fail.

## Post-deploy runs

`/factory-test <id> --env <name>` runs only the **Post-deploy checks** section against that environment's URL, read-mostly, and appends results under a dated heading.
