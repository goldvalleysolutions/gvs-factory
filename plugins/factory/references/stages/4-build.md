# Stage 4: Build

Goal: the spec, implemented the project's way, with every check green.

1. Create the branch `<branch_prefix><id>` from the default branch.
2. Work test-first: follow `../practices/test-first.md` for every acceptance criterion. When something fails unexpectedly, follow `../practices/root-cause.md`.
3. Follow the design and the cited rule IDs. When the code shows the design was wrong, fix the design in a spec **Amendment** (dated, with the reason) before changing course.
4. Run every command in `config.yaml` `commands`: lint, typecheck, tests, build, dependency audit, secret scan. Fix what fails. Empty commands are recorded as "not configured".
5. Commit in small steps with messages that name the acceptance criterion.
6. Fill the **Checks at hand-off** table in `run-report.md` by `../practices/evidence.md`: every row has the command and its result.

**Done when** every configured check is green and every acceptance criterion has code and a test. High or critical vulnerabilities count as red. Then `spend`, then `stage <id> test`.
