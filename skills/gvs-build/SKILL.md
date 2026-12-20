---
name: gvs-build
description: Implements a planned slice or a Fast-lane fix on a branch off test, verifies it locally, and opens a pull request into test.
disable-model-invocation: true
argument-hint: <brief or plan slice>
---

# gvs-build

The factory root is two folders above this skill's base directory. `docs/process.md` there is the authority; this skill is the working checklist for its section named below. Section: 5 steps 4 and 5, and the pull request description.

1. **Branch** from `test`: `feat/<slug>` or `fix/<slug>`. Never target `main` unless the human approved an emergency hotfix in their own words.
2. **Follow the approved patterns** named in the plan or standards. A new pattern goes back through `gvs-plan`.
3. **Test first** for business logic, parsing and state handling: write the test, run it and see it fail for the right reason, then write the least code that passes, then tidy with the test green.
4. **Root cause before fixing.** When something breaks: reproduce it, read the actual error, find where the bad value comes from, form one hypothesis and test it. Fix the cause, not the symptom, and add a test that would have caught it.
5. **Two strikes.** If two consecutive attempts fail on the same error, stop and report what you tried.
6. **Verify locally** on the exact head with a clean tree: `bash <factory-root>/scripts/verify-local.sh`. gitleaks and Semgrep must run and pass. Fix until there's no FAIL.
7. **Open the PR into `test`** with: summary (what changed, which brief or slice); verification evidence (commands, results, before/after screenshots for UI); the Local verification block; merge risk (Low, Medium, High) with rollback notes. Fill `templates/build-report.md` and link it.
8. **Hand off** to `gvs-review` in a fresh session that didn't write this code.

**Done when** the PR is open into `test`, its Local verification block shows no FAIL on the current head, and every acceptance criterion has evidence in the description.

## Handling review findings

Take only the Arbiter's kept findings. For each, check it against the code and the brief before editing; if it's wrong, reply on the PR with evidence instead of changing code. Push, re-run local verification on the new head, and request the next review round.
