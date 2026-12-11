# The software factory process

This document defines **Software Factory v2** (December 11, 2026): how a change moves from an idea to the `main` branch using seven custom skills. It replaces the earlier step-by-step process. The third-party Superpowers plugin is retired. It is tool-neutral. The examples assume Git and a hosted Git service with pull requests (for example GitHub), but any equivalent works.

## 1. Principles

1. **Brief before build.** Every change starts with a concise brief whose acceptance criteria each have a "How to verify" line.
2. **Approved patterns only.** Each repo keeps living standards in `docs/*-standards.md`. Planning, building, and review check against them. A new shape or a change to a standard needs the human's approval first.
3. **Evidence or it did not happen.** Only reviewer evidence, the Local verification block, and eval results count. The builder's own report is a list of claims to check, not proof.
4. **Independent review, visible on the pull request.** The review is done by an agent that did not write the code, and its verdict is posted as a comment on the GitHub pull request.
5. **Capped loops.** At most three review rounds, then the human decides. Evals get one full run plus at most two fix rounds.
6. **A human owns `main`.** Agents may merge to `test`. Only the human merges to `main`.
7. **Limited work in progress.** No new Full-lane work starts while two or more items are waiting on the human's hands-on test.

## 2. Roles

| Role | Kind | Responsibilities |
|---|---|---|
| Human | Person | Sets direction, approves Full-lane briefs, approves new shapes and standards changes, holds secrets and permissions, tests `test` hands on, decides every flagged item and every escalated loop, and is the only one who merges to `main`. |
| PM agent | AI agent | Writes briefs with `gvs-brief` and Full-lane plans with `gvs-plan`, arranges the independent review, and runs `gvs-ship` (merge to `test`, human-test checklist, WIP cap, run log). |
| Developer agent | AI agent | Builds with `gvs-build` (directly or by launching a coding agent), opens the pull request into `test`, runs local verification, handles kept review findings, and runs `gvs-eval` for plugin and agent-behavior changes. |
| Reviewer | AI agent, independent of the builder | Runs `gvs-review` on the exact head commit and posts the verdict as a GitHub PR comment. |
| CI | Automation | Builds and publishes images, deploys and releases. Validation is local (`standards/ci-minutes.md`). |

## 3. The seven skills

| Skill | Used when | What it produces |
|---|---|---|
| `gvs-init` | Starting a new repository or onboarding an existing one | After one interview round of up to 5 to 7 questions, `docs/architecture-standards.md` and `docs/ui-standards.md` plus any other `docs/<topic>-standards.md`, committed to `test` only after the human approves the baseline |
| `gvs-brief` | Starting a new feature, page, plugin, or fix | A one-page brief with testable acceptance criteria and a lane (Fast or Full) |
| `gvs-plan` | Full-lane work, after the brief is approved | Thin end-to-end slices and a test/eval plan, checked against the repo's Architecture Standards & Patterns document |
| `gvs-build` | Implementing a planned slice or a Fast-lane fix | A feature branch off `test` and a pull request into `test` |
| `gvs-review` | A pull request is ready for review, or a new head is pushed | One GitHub PR comment per round with the two-pass verdict |
| `gvs-eval` | Plugin or agent-behavior changes | Bounded eval results with failures tagged by root cause |
| `gvs-ship` | A pull request passes review (and evals, for plugins) | A squash-merge into `test`, a human-test checklist, and one run-log line |

## 4. Lanes

`gvs-brief` assigns the lane:

- **Fast lane:** copy edits, content updates, and small isolated fixes with no new architecture or UX pattern changes. The flow is brief, build, review, ship.
- **Full lane:** new features, new pages, plugins, multi-file refactors, or any change touching architecture, UX patterns, or security. The flow adds planning after the brief, and bounded evals for plugin or agent behavior.

**Clarifying questions.** `gvs-brief` resolves what it can from existing docs, repos, and context. If real ambiguity remains, it asks at most one round of up to five focused questions.

**Approval.** A Full-lane brief needs the human's explicit approval before `gvs-plan`. A Fast-lane brief goes straight to `gvs-build`.

**Work-in-progress cap.** Do not start new Full-lane work while two or more items are already waiting on the human's hands-on test.

## 5. How a job flows

```mermaid
flowchart TD
  A[Request] --> B[gvs-brief: brief and lane]
  B --> C{Lane?}
  C -- Fast --> F[gvs-build: branch off test, PR into test]
  C -- Full --> D{Human approves brief?}
  D -- no --> P[Parked or reworked]
  D -- yes --> E[gvs-plan: slices against docs/*-standards.md]
  E --> F
  F --> G[Local verification on exact head]
  G --> H[gvs-review: four lenses, then Arbiter, PR comment]
  H -- kept findings, rounds left --> F
  H -- unresolved after round 3 --> N[Human decides]
  H -- PASS --> I{Plugin or agent behavior?}
  I -- yes --> J[gvs-eval: 1 full run, max 2 fix rounds]
  J -- failures after fix round 2 --> N
  J -- PASS --> K[gvs-ship: squash-merge to test]
  I -- no --> K
  K --> L[Human-test checklist]
  L --> M[Human tests test hands on]
  M -- punch list --> F
  M -- OK --> O[Human merges test to main]
  K --> R[Run log line in factory-run-log.jsonl]
```

1. **Init (once per repo).** `gvs-init` starts a new repository or onboards an existing one, beginning from a Next.js + Tailwind base template for web apps (or the closest approved shape for non-web repos), runs one focused interview round of up to 5 to 7 questions, and generates `docs/architecture-standards.md` and `docs/ui-standards.md` plus any other `docs/<topic>-standards.md`; the human approves the baseline before it is committed to `test` (section 6).
2. **Brief.** `gvs-brief` writes the goal, target user, in-scope items, explicit non-goals, numbered acceptance criteria each with a "How to verify" line, security and privacy constraints, and the lane.
3. **Plan (Full lane).** `gvs-plan` reads the repo's standards, splits the work into thin end-to-end slices that can be built, reviewed, and verified independently, and maps each criterion to positive, negative, and environment checks. For plugins or agent workflows it defines the bounded evaluation set and pass criteria. At most one plan revision round, then open trade-offs go to the human.
4. **Build.** `gvs-build` branches from `test`, follows the approved patterns, writes a failing test first for business logic, parsing, or state handling, finds the root cause before fixing, and opens a pull request into `test`. If two consecutive attempts fail on the same error, it stops and reports. It never targets `main` unless the human explicitly approved an emergency hotfix.
5. **Local verification.** The builder runs `scripts/verify-local.sh` on the exact head commit and adds the Local verification block to the pull request. gitleaks and Semgrep must run and pass; they cannot be skipped, and a missing scanner is a failure.
6. **Review.** `gvs-review` runs the two-pass review and posts the verdict as a GitHub PR comment (section 7). Only findings the Arbiter kept go back to the builder, who verifies each finding against the code and spec before editing.
7. **Evals (plugins and agent behavior).** `gvs-eval` runs the bounded evaluation (section 8).
8. **Ship to `test`.** `gvs-ship` confirms a `PASS` verdict on the latest head commit (and passing evals for plugins), squash-merges into `test`, writes one combined human-test checklist of 20 minutes or less, checks the WIP cap, and appends one run-log line (section 9).
9. **Human check and `main`.** The human tries the change on `test` and is the only one who merges `test` into `main`. If an approved hotfix ever lands directly on `main`, `main` is synced back into `test` immediately.

### Pull request description

Every pull request from `gvs-build` includes:

1. **Summary:** what changed and which brief or slice it satisfies.
2. **Verification evidence:** commands run, test results, and before/after visuals or screenshots for UI work.
3. **Merge risk:** Low, Medium, or High, plus any rollback notes.

## 6. Living standards: `docs/*-standards.md`

Each repo keeps its own living standards documents, named `docs/<topic>-standards.md`, for example `docs/architecture-standards.md`, `docs/ui-standards.md`, or `docs/ux-standards.md`.

- **Bootstrapped with `gvs-init`**, which starts from a Next.js + Tailwind base template for web apps (or the closest approved shape for non-web repos), runs one focused interview round of up to 5 to 7 questions with the human, and generates `docs/architecture-standards.md` and `docs/ui-standards.md` plus any other `docs/<topic>-standards.md`. The baseline is committed to `test` only after the human approves it.
- **Approved by the human** before they become the baseline.
- **Enforced by `gvs-plan`**, which reads them before designing and names the approved shape each slice follows; **by `gvs-build`**, which follows them and sends any new pattern back through `gvs-plan`; and **by `gvs-review`**, which checks the pull request against them.
- **Changed only with approval.** A new shape or a change to a standard needs the human's approval or clarification first. Once approved, the change is written into the document with the date and recorded in its change log, and logged as `standards_changes_approved` in the run log.

The shared standards in [`standards/`](../standards) still apply where they cover the work: bot architecture, bot READMEs, brand and style, CI minutes, and the definition of done.

## 7. Review: two-pass `gvs-review`

- **Independence:** run by an agent that did not write the code on the pull request.
- **Exact commit:** every round records the exact head commit SHA being reviewed.
- **Round cap:** at most **3 review rounds** per pull request. If still unresolved after round 3, the human decides.

### Pass 1: four specialist lenses

The reviewer inspects the diff, changed files, acceptance criteria, and the repo's Architecture Standards & Patterns document across four lenses:

1. **Requirements & Spec:** does the change satisfy every acceptance criterion in the brief or plan, with no missing edge cases?
2. **Architecture & Standards/Patterns:** does it follow the repo's living standards, approved shapes, and code conventions?
3. **UX & Visuals:** does it conform to accepted UX patterns, responsiveness (desktop and mobile), accessibility, and formatting rules?
4. **Security & Privacy:** auth, permissions, injection and XSS, secret handling, data boundaries, and unintended side effects.

### Pass 2: Arbiter triage

The Arbiter reviews every Pass 1 finding to separate genuine defects from nitpicks before anything goes back to the builder:

- **Keep:** real bugs, missing requirements, regressions, architecture or UX pattern drift, security risks, or missing verification evidence.
- **Dismiss (nitpick):** purely stylistic preferences not backed by the repo's standards, or speculative concerns with no realistic impact.
- **Strict bar:** architecture and UX pattern violations and security issues must be evaluated very carefully before being dismissed. Dismissing any of them requires an explicit written justification in the PR comment.

### The GitHub PR comment

One structured comment per round containing:

- **Reviewed SHA** and **Round #**
- **Lens Verdict Table:** `PASS` or `CHANGES` for each of the 4 lenses
- **Kept Findings (Action Required):** file and line, lens, why it matters, and what fixes it
- **Dismissed Findings (Arbiter Notes):** Pass 1 items filtered out as nitpicks, each with a written rationale

## 8. Evals: bounded `gvs-eval`

For plugin or agent-behavior changes:

- **Hard budget:** **1 full baseline eval run** plus at most **2 fix rounds**. If failing cases remain after round 2, stop and escalate to the human with the failure breakdown.
- **Tag before rerunning:** before changing anything or starting a rerun, classify every failure:
  - `product`: a real defect in the plugin, prompt, tool, or code.
  - `test`: a flaky, overly strict, or mis-specified eval assertion.
  - `fixture`: broken test data, environment, or mock setup.
- **One PR per fix round:** bundle all fixes for a round into a single pull request targeting `test`.
- **Record counts:** capture pass/fail counts and tag totals (`product` / `test` / `fixture`) for the PR description and the run log.

## 9. Ship and the factory run log

`gvs-ship` squash-merges a reviewed pull request into `test`, prepares the human-test checklist, and enforces the WIP cap. Whenever a feature or pull request merges to `test` or `main`, it appends one JSON line to the factory run log, `factory-run-log.jsonl`, written from the merged pull request. Every path referenced in the line is checked to exist.

### Run log schema (v2)

One JSON object per line. Lines written before v2 keep their original fields.

**Core fields**

| Field | Type | Description |
|---|---|---|
| `date` | string (`YYYY-MM-DD`) | Merge date (America/New_York) |
| `repo` | string | `owner/repo` |
| `pr` | int | Feature pull request number |
| `release_pr` | int or null | Release pull request number when `test` merges to `main` |
| `target_branch` | string | `"test"` or `"main"` |
| `merge_sha` | string | Short 7-character merge commit SHA |
| `title` | string | Short feature or pull request title |
| `flow` | string[] | Ordered process steps followed, for example `["brief","plan","build","review","eval","test","main"]` |
| `artifacts` | string[] | Paths to the briefs, plans, review and eval reports, and checklists for the run (each must exist) |
| `elapsed_hours` | number | Wall-clock hours from brief to merge (rounded to 0.1 h) |
| `friction` | string | One short note on anything that slowed the work down or could be tuned |

**v2 fields**

| Field | Type | Description |
|---|---|---|
| `lane` | string | `"fast"` or `"full"`, as assigned by `gvs-brief` |
| `skills_used` | string[] | v2 skills actually used, for example `["gvs-brief","gvs-plan","gvs-build","gvs-review","gvs-ship"]` |
| `review_rounds` | int | Number of `gvs-review` rounds (at most 3) |
| `review_comment_urls` | string[] | GitHub PR comment URLs of the `gvs-review` verdicts, one per round |
| `findings_kept` | int | Findings the Arbiter kept, summed across rounds |
| `findings_dismissed` | int | Findings the Arbiter dismissed as nitpicks, summed across rounds |
| `eval_runs` | int or null | Full eval runs (plugins only; `null` when not applicable) |
| `fix_rounds` | int or null | Eval fix rounds after the baseline run (at most 2; `null` when not applicable) |
| `bug_tags` | object or null | Eval failure counts by root cause: `{"product": n, "test": n, "fixture": n}`; `null` when no eval ran |
| `standards_changes_approved` | string[] | New shapes or standards changes the human approved during the run, each naming the standards entry added or changed; `[]` if none |
| `direct_to_main` | bool | `true` only for a human-approved hotfix merged straight to `main` |
| `hours_waiting_on_mike` | number or null | Hours the item waited on the human's hands-on test |
| `lessons` | string[] | One concise lesson per rework round |

### Example v2 line (fictional)

```json
{"date":"2026-12-15","repo":"goldvalleysolutions/example","pr":42,"release_pr":null,"target_branch":"test","merge_sha":"abc1234","title":"Example change","lane":"full","flow":["brief","plan","build","review","eval","test"],"skills_used":["gvs-brief","gvs-plan","gvs-build","gvs-review","gvs-eval","gvs-ship"],"artifacts":[],"review_rounds":2,"review_comment_urls":[],"findings_kept":3,"findings_dismissed":2,"eval_runs":2,"fix_rounds":1,"bug_tags":{"product":1,"test":1,"fixture":0},"standards_changes_approved":[],"direct_to_main":false,"hours_waiting_on_mike":4.5,"elapsed_hours":6.2,"lessons":["Weekday cases need a fixed eval date in fixtures."],"friction":"One grader was too strict."}
```

## 10. Always flagged for the human

These always go to the human, even when the review passes.

- Auth, permissions, signed links, secrets handling
- Money: paid services, API keys, spend, anything that could bill
- Deploy or runtime config: containers, CI workflows, build scripts, ports or bind addresses
- Database schema changes and migrations
- Messages to real people or real providers (email, SMS, voice, outbound webhooks)
- Writing production data
- New dependencies
- Public exposure: making a repo public, publishing packages or images, opening network access
- Safety-critical logic
- Product or business decisions (thresholds, prices, public copy)

Approval rules:

- Nothing is sent, published, paid for, deployed or merged to `main` without the human's explicit OK.
- An agent's say-so is never approval. Only the human's own words count.
- There is no automatic merge to `main`.

## 11. Related files

- [`docs/adopt.md`](adopt.md)
- [`standards/definition-of-done.md`](../standards/definition-of-done.md)
- [`standards/ci-minutes.md`](../standards/ci-minutes.md)
- [`standards/brand-and-style.md`](../standards/brand-and-style.md)
- [`standards/bot-architecture.md`](../standards/bot-architecture.md)
- Templates kept for reference: [`templates/spec.md`](../templates/spec.md), [`templates/build-report.md`](../templates/build-report.md), [`templates/ready-to-merge.md`](../templates/ready-to-merge.md), [`templates/lessons-log.md`](../templates/lessons-log.md), [`templates/architect-handoff.md`](../templates/architect-handoff.md), [`templates/test-matrix.md`](../templates/test-matrix.md), [`templates/review.md`](../templates/review.md)
