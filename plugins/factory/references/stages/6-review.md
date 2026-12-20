# Stage 6: Review

Goal: catch what tests don't: standards breaks, security holes, and designs that work but shouldn't ship.

Dispatch the `reviewer` agent with this guide's path, the diff against the default branch, the spec, `test-results.md` and the knowledge files. It reviews in three passes:

1. **Conventions**: every changed line against the cited rules and the code around it. Findings carry the rule ID.
2. **Security**: `security.md` rules, plus authorisation on every write (can this caller change *this* record?), input validation, secrets, injection.
3. **Skeptic** (tier 2 and up): argue that the change is wrong. Missed cases, a simpler design, a criterion met by accident.

Each finding gets a severity: critical, high, medium, low.

## The nitpick filter

Drop findings that are taste, not rules: naming preferences with no rule, formatting a formatter owns, "consider" suggestions with no defect behind them. Count them in the run report; don't list them.

## Outcome

- Critical or high open: back to build with the findings (`stage <id> build`). At `pipeline.review_rounds`, stop and `fail` with the findings.
- Medium: fix if cheap, otherwise list in the explainer under **Left open**.
- Low: record only.

A pattern seen three or more times with no rule becomes a proposal in `work/knowledge-proposals.md`, never a direct edit to knowledge.

**Done when** no critical or high finding is open. Then `stage <id> ship`.
