# Stage 4: Build

Goal: the spec, implemented the project's way, with a passing gate.

1. Create the branch `<branch_prefix><id>` from the base branch, if it doesn't exist.
2. Read `spec.md` and `test-plan.md`, and only the knowledge rules the spec cites under **Standards applied** (`grep -rn "BE-004" .factory/knowledge/`), not whole knowledge files.
3. Work test-first: follow `../practices/test-first.md` for every acceptance criterion. Run only the tests you're working on while you go; the gate runs everything. When something fails unexpectedly, follow `../practices/root-cause.md`.
4. Follow the design and the cited rule IDs. When the code shows the design was wrong, fix the design in a spec **Amendment** (dated, with the reason) before changing course.
5. Commit in small steps with messages that name the acceptance criterion. Commit everything: the gate refuses a dirty tree.
6. Run `gate <id>`. It runs every command in the base branch's `config.yaml` and writes `gate-r<N>.md`.
   - Exit 0: copy its table into **Checks at hand-off** in `run-report.md`.
   - Exit 12: read only `gate-r<N>.md` (the failing check and the end of its output), fix, commit, and run the gate again. Open `gate-r<N>.log` only when those lines aren't enough.
   - A protected-path failure means the branch changed factory config or knowledge. Revert those changes; standards change through `/factory-update` on the base branch.
   - A quality-floor failure means the branch got closer to green by lowering the bar: a new suppression comment (`@ts-ignore`, `eslint-disable`, `# noqa`, `nosemgrep`…), a skipped or focused test, an empty catch block, a deleted test file, or assertions removed from a test that stays. Fix the cause instead. If one is genuinely needed, `ask` the human; an exception goes in `.factory/knowledge/exceptions.md` on the base branch.
7. When sent back from test or review, run `scope <id>`, read only the rows and findings it lists, fix those and nothing else, and gate again. Improvements you notice on the way go to `work/backlog.md`.

**Done when** the gate passes for the current commit. Then `spend`, then `stage <id> test`. The engine refuses the move without a passing gate.
