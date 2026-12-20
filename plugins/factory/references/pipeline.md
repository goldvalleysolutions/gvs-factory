# Pipeline

Seven stages. Each stage has its own guide in `stages/`. Read only the guide for the stage you're entering, when you enter it.

| # | Stage | Guide | Ends when |
| --- | --- | --- | --- |
| 1 | Intake | `stages/1-intake.md` | the request and every attachment are in `work/<id>/` and the tier is set |
| 2 | Readiness | `stages/2-readiness.md` | the item scores at or above the threshold, or questions are out |
| 3 | Spec | `stages/3-spec.md` | spec, test plan, explainer draft and estimate are written; approval requested |
| 4 | Build | `stages/4-build.md` | every check in the run report is green |
| 5 | Test | `stages/5-test.md` | every test-plan row has a result |
| 6 | Review | `stages/6-review.md` | no critical or high finding is open |
| 7 | Ship | `stages/7-ship.md` | PR opened (or branch left local) and the explainer is final |

## Tiers

| Tier | Example | Floor |
| --- | --- | --- |
| 0 | copy change, config value | spec can be one paragraph; auto-approved if `config.yaml` allows; tests still run |
| 1 | a bug fix, one endpoint | full spec, test plan, review |
| 2 | a feature across several files | architect pass with a diagram, review with the skeptic |
| 3 | cross-repo, data migration, auth | everything in tier 2, strict profile forced, human approval of the migration plan |

Raise the tier when blast radius turns out bigger than it looked. Lowering it needs the human.

## Profiles

- **fast** (default): intake through build in this session. The test planner and the tester run as fresh subagents, so they start without the developer's context. Review runs in this session after reading only the diff, spec and test results.
- **strict**: every stage after spec runs as a fresh subagent with only the work-item folder and the knowledge files.

## Loop limits

Review sends work back to build at most `pipeline.review_rounds` times (default 3). After that, stop with the open findings in the run report and `fail`.

## Spend

After each stage, record spend with `spend <id> <usd> --minutes N` using the host's cost figure when it has one, or an estimate otherwise. Exit 11 means stop now.
