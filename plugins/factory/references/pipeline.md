# Pipeline

Seven stages. Each stage has its own guide in `stages/`. Read only the guide for the stage you're entering, when you enter it.

| # | Stage | Guide | The engine lets it move on when |
| --- | --- | --- | --- |
| 1 | Intake | `stages/1-intake.md` | `request.md` has `DECISION: ACCEPT` or `NEEDS-INFO` (REJECT ends it) |
| 2 | Readiness | `stages/2-readiness.md` | the item scores at or above the threshold, or questions are answered |
| 3 | Spec | `stages/3-spec.md` | you approve the spec and estimate (exit 20 until then) |
| 4 | Build | `stages/4-build.md` | `gate <id>` passes for the current commit |
| 5 | Test | `stages/5-test.md` | every row in `test-results.md` is `pass` |
| 6 | Review | `stages/6-review.md` | `review.md` shows 0 critical and 0 high, and the gate still holds |
| 7 | Ship | `stages/7-ship.md` | a synced gate passes, then the merge policy merges or asks you |

## Scope: done means done

One request, one work item, one delivery. The request is the whole scope. When the item reaches `done`, the factory stops. Findings left open are notes in the explainer and `work/backlog.md`, and lessons wait in `work/knowledge-proposals.md`. Nothing else is delivered, filed as ready, offered or started. The factory runs again only when the human asks for new work in their own words. The ship guide's **After done** has the steps.

## Tiers

| Tier | Example | Floor |
| --- | --- | --- |
| 0 | copy change, config value | spec can be one paragraph; auto-approved if `config.yaml` allows; tests still run |
| 1 | a bug fix, one endpoint | full spec, test plan, review |
| 2 | a feature across several files | architect pass with a diagram, test planner, review with the skeptic |
| 3 | cross-repo, data migration, auth | everything in tier 2, strict profile forced, human approval of the migration plan |

Raise the tier when blast radius turns out bigger than it looked. Lowering it needs the human.

## Profiles

- **fast** (default): intake through spec in this session. At approval, the build starts from files: when the host can start a fresh agent, the build runs in one with only the work-item path. The test planner, tester and reviewer always run as fresh agents, so they start without the builder's context.
- **strict**: every stage after spec runs as a fresh agent with only the work-item folder and the knowledge files, and the security pass gets its own agent.

## Rounds

A round is one build → gate → test → review pass. Round 1 tests every row and reviews the whole change. Only evidence sends work back to build: a `fail` test row, a critical or high finding, or a failed gate. The engine refuses a send-back without one, and records what the rework is for.

A rework round is scoped: `scope <id>` lists the failed rows, the findings to close and the files the rework changed. The tester reruns the failed rows and every row that covers a changed file, and carries the rest over; the reviewer checks the listed findings are closed and reviews only the rework's diff. The gate still runs every check on the final commit.

After `pipeline.review_rounds` rounds (default 3: one full round and two rework rounds) the engine refuses another. Ask the human with `ask`. Only an answer that asks for another round grants one, and exactly one: record it with `answer <id> <qid> <text> --grant-round`.

## Spend

After each stage, record spend with `spend <id> <usd> --minutes N` using the host's cost figure when it has one, or an estimate otherwise. Exit 11 means stop now.

## Context discipline

Tokens go to reading. These rules keep a run small enough to finish inside a plan's limits:

1. **Files carry the work, not the conversation.** Each stage writes its result to `work/<id>/` with header lines and a `## Summary`. `work/` is in the factory's state directory, never in the product's version control: `factory.mjs path <id>` prints the item's folder, and that's the path to hand to agents. The next stage reads those, not the chat that produced them.
2. **Read headers first.** To learn where an item stands, run `status <id> --brief` or read a file's header lines and summary. Open a whole file only when the step needs its detail.
3. **Pass paths, not contents.** When dispatching an agent, give it file paths. Never paste a spec, diff or log into its prompt.
4. **Scripts run the checks.** `gate <id>` runs lint, types, tests and build and writes a short result. Read `gate-r<N>.md`; open the `.log` only when its last lines aren't enough. Never rerun the full suite by hand to see the same thing.
5. **Grep, don't browse.** Find code with `grep` and open the files that match. Read knowledge rules by ID (`grep -n "UI-004" .factory/knowledge/*.md`), not whole files.
6. **Size the model to the stage.** `config.yaml` `models` maps each stage to small, medium or large; the host maps those to its own models. Large is for spec and build.
7. **Fewer agents for small work.** Below tier 2 the spec author writes the test plan and the reviewer skips the skeptic. One reviewer runs every pass the surfaces call for.
8. **Fresh context per item.** `/factory-run` gives each item its own agent or session, and keeps only one status line per item itself.
9. **One-line replies.** Every dispatched agent replies with one line (its result header); the detail is in its file.
