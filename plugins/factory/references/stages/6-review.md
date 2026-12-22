# Stage 6: Review

Goal: catch what tests don't: standards breaks, security holes, and designs that work but shouldn't ship.

## Passes

Pick the passes from `config.yaml` `review`:

- **always**: conventions: every changed line against the cited rules and the code around it.
- **by surface**: for each surface in `request.md`, the passes listed under `review.surfaces` (for example `ui` adds `ux` and `ui`; `security` and `payments` add `security`).
- **skeptic** at `review.skeptic_min_tier` and up: argue that the change is wrong. Missed cases, a simpler design, a criterion met by accident.

Dispatch one `reviewer` agent (model size `models.review`; small for tier 0 and 1 with no surfaces) with this guide's path, the list of passes, the engine path (`<plugin-root>/scripts/factory.mjs`), and paths to `spec.md` and `test-results.md`.

In a rework round (`scope <id>` says so), the reviewer checks that each finding the scope lists is closed and reviews only the rework's diff (`git diff <scope from>..HEAD`). A new finding in code the rework didn't change goes to `work/backlog.md`; it never blocks. It reads the diff against the base branch, the changed files, and only the knowledge rules the spec cites or the diff obviously touches. One reviewer reading the diff once is cheaper than one agent per pass; for tier 3 or the strict profile, run the security pass as its own fresh agent.

What each pass looks for:

| Pass | Looks for |
| --- | --- |
| conventions | rule IDs broken, code that doesn't match its neighbours |
| security | `security.md` rules, authorisation on every write (can this caller change *this* record?), input validation, secrets, injection |
| ux | the flow a person goes through: states, errors, empty and loading, copy |
| ui | `ui-style.md` rules, spacing, type, colour tokens, responsive breakpoints |
| data | migrations reversible, backfills safe, indexes, nullability |
| infra | CI, deploy and hosting changes, secrets in config |
| skeptic | the strongest case that this change is wrong |

Every pass also covers the reviewer's items in `../definition-of-done.md`. Read the tests before the code and check they'd fail without the change.

Each finding gets a severity: critical, high, medium, low.

## The nitpick filter

Drop findings that are taste, not rules: naming preferences with no rule, formatting a formatter owns, "consider" suggestions with no defect behind them. Count them; don't list them.

## review.md

The reviewer writes `work/<id>/review.md`:

```markdown
CRITICAL: 0
HIGH: 0
MEDIUM: 1
LOW: 2
PASSES: conventions, security

## Summary
- 3 to 5 bullets

## Findings
| ID | Severity | Pass | Rule | File:line | Problem | Fix as an acceptance criterion |

Nitpicks dropped: 4
```

and replies with one line: its four counts.

## Outcome

- Critical or high open: back to build with the findings (`stage <id> build`). At `pipeline.review_rounds` the engine refuses another round: ask the human with `ask`, giving the open findings as choices (fix anyway, accept the risk, drop the item).
- Medium and low: never a reason for another round; the engine refuses one. List them in the explainer under **Left open** and in `work/backlog.md`, as notes. A finding never becomes a new work item or delivery on the factory's own initiative.

A pattern seen three or more times with no rule becomes a proposal in `work/knowledge-proposals.md`, never a direct edit to knowledge.

**Done when** `review.md` shows no critical or high finding. Then `stage <id> ship`; the engine refuses it otherwise.
