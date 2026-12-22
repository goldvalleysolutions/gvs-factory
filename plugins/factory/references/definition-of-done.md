# Definition of done

A work item is done when everything below is true. The engine checks most items mechanically, so an agent's word alone can't satisfy them. Each item names the stage or command that checks it.

| # | Done means | Checked by |
| --- | --- | --- |
| 1 | Every acceptance criterion passes, with evidence from someone who didn't build it | Test stage: every test-plan row has a result and evidence; the engine refuses review while a row says `fail` |
| 2 | Every configured check passes on the exact commit being delivered, after bringing in the base branch | `gate <id> --sync`; `decide` escalates without it |
| 3 | The checks come from the base branch, and the branch didn't change them or the standards | The gate reads commands from the base branch and fails a branch that changes protected paths |
| 4 | Green wasn't reached by lowering the bar: no new suppressions, skipped tests, empty catch blocks, deleted tests or removed assertions | The gate's quality-floor check, against the base branch's exceptions |
| 5 | An independent review found no open critical or high findings, within `pipeline.review_rounds` | Review stage; the engine refuses ship with any open, and caps the rounds |
| 6 | The tests would fail without the change | Reviewer: reads the tests first (see below) |
| 7 | Scope held: nothing outside the spec changed, and nothing was started that wasn't asked for | Spec **Scope**; reviewer; "done means done" in `pipeline.md` |
| 8 | No secrets and no real personal data: examples and fixtures use made-up data | `commands.secrets` in the gate; reviewer (`high`) |
| 9 | Docs match the behaviour: README, `AGENTS.md`, example config and help text | Reviewer (`medium`, listed under **Left open** when missing) |
| 10 | Product decisions (prices, limits, thresholds, copy the request didn't settle) are config defaults, not hard-coded | Intake records `product-decision`; reviewer (`medium`) |
| 11 | Everything that always comes to the human is named | `decide` escalates the surfaces in `merge-policy.yaml` `escalate_surfaces`, escalated paths, large changes and untested rows; the explainer lists them under **For your attention** |
| 12 | The human said yes to the merge, unless the merge policy cleared it | `merge <id> --human`, or `merge <id>` in auto mode with policy, approver and a synced gate in agreement |

## For the reviewer: verify the verification

Read the test changes before the code. For each acceptance criterion, find its test and ask whether it would fail without the change. Count these as findings under the `conventions` pass:
- an assertion that can't fail;
- a mock that replaces the thing under test;
- a test that checks how the code works instead of what it does;
- a criterion with no test and no recorded manual run.

Severity: `high` when it's the only evidence for an acceptance criterion, otherwise `medium`.

For a new dependency, check it's needed, maintained and licence-compatible. Severity: `medium`, unless it brings a security problem.

## Project additions

A project can add its own items, such as an end-to-end suite that must pass on desktop and mobile, as knowledge rules with IDs. They're imported from shared standards when it uses them (see `/factory-initialize`). The reviewer checks the cited ones like any other rule.
