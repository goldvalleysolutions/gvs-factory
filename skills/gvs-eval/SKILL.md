---
name: gvs-eval
description: Runs a bounded evaluation for plugin or agent-behavior changes, tagging every failure by root cause before any rerun.
disable-model-invocation: true
argument-hint: <pull request or eval set>
---

# gvs-eval

The factory root is two folders above this skill's base directory. `docs/process.md` there is the authority; this skill is the working checklist for its section named below. Section: 8, Evals.

1. **Baseline:** one full run of the eval set from the plan. Record pass and fail counts.
2. **Tag every failure** before changing anything: `product` (real defect), `test` (flaky, too strict or mis-specified assertion), or `fixture` (broken data, environment or mock).
3. **Fix round:** fix all tagged failures in one PR into `test`, then rerun the full set. At most two fix rounds.
4. **Escalate** to the human with the failure breakdown if anything still fails after round 2.
5. **Record** pass and fail counts and tag totals in the PR description, for the run log.

**Done when** the set passes within the budget, or the human has the breakdown.
