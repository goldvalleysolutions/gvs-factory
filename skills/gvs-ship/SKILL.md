---
name: gvs-ship
description: Squash-merges a reviewed pull request into test, writes the human-test checklist, enforces the WIP cap and appends the run-log line.
disable-model-invocation: true
argument-hint: <pull request>
---

# gvs-ship

The factory root is two folders above this skill's base directory. `docs/process.md` there is the authority; this skill is the working checklist for its section named below. Section: 5 step 8, and 9.

1. **Confirm** the latest `gvs-review` comment says PASS for the current head SHA, and evals passed for plugin work. Otherwise stop.
2. **Squash-merge** into `test`. Never merge to `main`.
3. **Checklist.** Write the human-test checklist with `templates/ready-to-merge.md`: what it is, how to try it, checks, and any always-flagged items. 20 minutes of testing or less.
4. **WIP cap.** Count items waiting on the human's hands-on test; if two or more, say no new Full-lane work starts.
5. **Run log.** Append one JSON line to `factory-run-log.jsonl` in the repo, using the v2 schema in process section 9. Check that every path in `artifacts` exists.

**Done when** the PR is merged into `test`, the checklist is posted where the human will see it, and the run-log line is written.
