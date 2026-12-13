# Definition of done

A change is done when every item below is true. The PM agent checks items 1 to 11 before writing the ready-to-merge note. The human checks item 12.

1. **Criteria met with evidence.** Every acceptance criterion in the brief (and the plan, for Full-lane work) passes, with Reviewer or Local verification evidence. The builder's own report does not count as evidence.

2. **Local verification on the exact head.** The pull request has a Local verification block with no FAIL, run on the commit being merged (see `standards/ci-minutes.md`). No stacked pull requests.

3. **Two-pass review posted on the pull request.** An independent `gvs-review`, run by an agent that did not write the code, reviewed the exact head commit and posted its verdict as a GitHub PR comment recording the reviewed SHA and round. The builder's claims do not substitute for this evidence.

4. **Review passes.** The `gvs-review` verdict on that same commit is `PASS`: Pass 1 checks the four lenses (Requirements & Spec, Architecture & Standards/Patterns, UX & Visuals, Security & Privacy), and Pass 2, the Arbiter, leaves no kept finding that blocks. This happens within 3 review rounds; after round 3 the human decides.

5. **Verification evidence is fresh.** The review checks that the verification evidence was run on the reviewed head. Tests run with no secrets, no network, and no paid calls. For plugin or agent-behavior changes, bounded `gvs-eval` passed within its budget (1 full run plus at most 2 fix rounds).

6. **Scope held.** No files changed outside the brief's areas. Out-of-scope items are untouched.

7. **No secrets or real personal data.** No keys, tokens, or `.env` files committed. Examples use fictional data.

8. **Docs updated.** README, `AGENTS.md`, and example config reflect any changed behaviour.

9. **Flags named.** Every always-flagged item the change touches is listed in the ready-to-merge note, and any product decisions are defaults in config, not hard-coded.

10. **Lessons recorded.** Where applicable, lessons are recorded, including one concise lesson per rework round in the factory run log. Lessons clarifying existing requirements (type: clarification) can be applied without approval; a clarification may only add or tighten, never remove or relax. New policy or standards changes (type: new-policy) require the human's approval and are never adopted automatically. An agent's say-so is never approval.

11. **Playwright e2e suite passes (or recorded N/A).** For application repos, the `tests/e2e/` Playwright suite PASSes in `scripts/verify-local.sh` on the head (see the rule below). For a genuinely application-free docs repository, the native N/A row records the rationale; that is not a PASS of an e2e suite and never uses invented desktop/mobile counts.

12. **Human approval.** The human has tried the change on `test` and merged it to `main`.

## Playwright end-to-end rule (2026-10-30)

Standing rule for core and every bot repo:

1. All user-facing testing uses Playwright.
2. The repo keeps a committed Playwright e2e suite under `tests/e2e/`. It runs on a desktop and a mobile project, with the stub LLM by default.
3. The suite has one opt-in live-provider smoke test, behind a marker or env flag, using a cheap model. Keys are never logged.
4. Every failure saves a screenshot and a trace.
5. `scripts/verify-local.sh` runs the suite, and it must PASS before any merge to `test`.
6. The pull request's Local verification block lists the suite result (passes per project) and the head SHA.
7. The Reviewer's evidence run includes the suite.
8. Any new user-facing behaviour adds or updates its e2e tests in the same pull request.
9. **N/A (narrow):** This docs-process repository has no application runtime, no browser UI, no `tests/e2e/` suite, and no configured Playwright command. Record `N/A (VERIFY_E2E_NA_REASON)` — not a PASS and not a failed-case waiver. Security scans (gitleaks, semgrep) must still be installed, execute, and pass; they cannot be skipped. `--allow-missing` is not acceptance.
