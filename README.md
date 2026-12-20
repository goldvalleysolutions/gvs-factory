# Gold Valley Solutions Software Factory

This repo defines a software factory: a process for turning ideas into working software with a team of AI agents and one human approver. It holds the process, shared standards (architecture, packaging, brand and style), and a local verification script. It contains no project code.

**Software Factory v2** (December 11, 2026) runs on seven custom skills. The third-party Superpowers plugin and the earlier step-by-step process are retired. Each consuming repo keeps its own living standards in `docs/*-standards.md`, created with `gvs-init`.

## Install

The factory is self-contained: the seven skills ship in this repo with the process, standards, templates and `verify-local.sh` they read.

```text
/plugin marketplace add goldvalleysolutions/gvs-factory
/plugin install gvs@gvs-factory-v1
```

Cursor reads `.cursor-plugin/plugin.json`; other hosts can load `skills/` directly. Local verification also needs gitleaks and Semgrep on the machine (trivy for container images).

## How it works

1. **Init.** `gvs-init` starts a new repository or onboards an existing one, beginning from a Next.js + Tailwind base template for web apps (or the closest approved shape for non-web repos), runs one focused interview round of up to 5 to 7 questions, and generates `docs/architecture-standards.md` and `docs/ui-standards.md` plus any other `docs/<topic>-standards.md`; the human approves the baseline before it is committed to `test`.
2. **Brief and lane.** `gvs-brief` turns a request into a one-page brief with acceptance criteria and a "How to verify" line for each, and assigns a lane.
   - **Fast lane:** copy edits, content updates, and small isolated fixes. Goes straight to build.
   - **Full lane:** new features, pages, plugins, multi-file refactors, or anything touching architecture, UX patterns, or security. The human approves the brief, then `gvs-plan` breaks it into thin end-to-end slices against the repo's standards.
3. **Build.** `gvs-build` builds on a branch off `test`, follows the approved patterns, and opens a pull request into `test`.
4. **Independent review.** `gvs-review`, run by an agent that did not write the code, reviews the exact head commit in two passes: four specialist lenses (Requirements & Spec, Architecture & Standards/Patterns, UX & Visuals, Security & Privacy), then an Arbiter that keeps real defects and dismisses nitpicks. The verdict is posted as a comment on the GitHub pull request. At most three rounds, then the human decides.
5. **Evals.** For plugin or agent-behavior changes, `gvs-eval` runs a bounded evaluation: one full run plus at most two fix rounds, with every failure tagged `product`, `test`, or `fixture`.
6. **Ship to test.** `gvs-ship` squash-merges a reviewed pull request into `test`, prepares a short human-test checklist, enforces the work-in-progress cap, and appends one line to the factory run log.
7. **Human check.** The human tries the change on `test` and is the only one who merges `test` into `main`.

**Work-in-progress cap:** no new Full-lane work starts while two or more items are waiting on the human's hands-on test.

Money, auth and permissions, deploys, database changes, messages to real people, new dependencies, public exposure and business decisions are always flagged for the human.

The full process is in [`docs/process.md`](docs/process.md). Consuming repos also read [`docs/adopt.md`](docs/adopt.md).

## The seven skills

| Skill | When it is used |
|---|---|
| `gvs-init` | Starting a new repository or onboarding an existing one: from a Next.js + Tailwind base template (or the closest approved shape for non-web repos), one interview round of up to 5 to 7 questions, then generate `docs/architecture-standards.md`, `docs/ui-standards.md`, and any other `docs/<topic>-standards.md`, committed to `test` only after the human approves the baseline. |
| `gvs-brief` | Starting a new feature, page, plugin, or fix: produce a concise brief with testable acceptance criteria and choose the Fast or Full lane. |
| `gvs-plan` | Full-lane work after the brief is approved: break it into thin end-to-end slices while enforcing the repo's Architecture Standards & Patterns document. |
| `gvs-build` | Implementing a planned slice or Fast-lane fix on a feature branch and opening a pull request into `test`. |
| `gvs-review` | Running an independent two-pass code review (four specialist lenses, then Arbiter triage) on a pull request and posting the verdict as a GitHub PR comment. |
| `gvs-eval` | Plugin or agent-behavior changes: run bounded model evaluations with root-cause failure tagging. |
| `gvs-ship` | After a pull request passes review: merge into `test`, prepare a concise human-test checklist, enforce WIP limits, and log the run. |

## Repo layout

```
.claude-plugin/           marketplace and plugin manifests
.cursor-plugin/           Cursor plugin manifest
skills/gvs-*/SKILL.md     the seven skills
LICENSE
NOTICE
README.md
AGENTS.md                 pointers to process, DoD, standards, and verify-local.sh
docs/
  process.md              the Software Factory v2 process: skills, lanes, standards, review, evals, ship, run log
  adopt.md                entry point for consuming repos
standards/
  bot-architecture.md     one image per bot, Core packaging and security
  readme-template.md      standard bot README
  brand-and-style.md      brand tokens, diagrams, site/blog
  ci-minutes.md           local verification and the little CI that remains
  definition-of-done.md   when a change counts as done
templates/
  spec.md                 build spec with acceptance criteria and Verify lines
  architect-handoff.md    earlier-version template, kept for reference
  test-matrix.md          earlier-version template, kept for reference
  lessons-log.md          lessons with disposition and approval
  build-report.md         the builder's report, first line is the status
  review.md               earlier-version review template, kept for reference
  ready-to-merge.md       the short note the human reads before merging
scripts/
  verify-local.sh         runs all checks locally and prints the Local verification block
```

## Local verification

All validation runs locally before a merge to `test` (see [`standards/ci-minutes.md`](standards/ci-minutes.md)). From the root of the repo under test, on a clean tree at the commit you want to merge:

```
bash /path/to/gvs-factory/scripts/verify-local.sh            # auto-detects stacks in . and in subdirectories
VERIFY_DIRS="frontend backend" bash scripts/verify-local.sh  # pick the directories yourself
bash scripts/verify-local.sh --allow-missing                 # local debug only; not merge acceptance
VERIFY_COMPOSE_TEST="curl -fsS localhost:8080/health" bash scripts/verify-local.sh  # compose up --wait, test, compose down -v
VERIFY_E2E_CMD="npx playwright test" bash scripts/verify-local.sh                   # e2e tests (default when tests/e2e/ exists; against the stack if there is one)
```

It detects npm and Python projects, Dockerfiles (`docker build` + `trivy image`) and compose files, always runs gitleaks and Semgrep (`p/ci`, or `SEMGREP_CONFIG`), and prints a Markdown block to paste into the pull request. It exits non-zero if any check fails or the tree is dirty. gitleaks and Semgrep must run and pass; a missing scanner is a failure, not a skip.

## Credits

The process was inspired by public discussion of AI software factories. Gold Valley Solutions took ideas, not files. All documents here are original work.

## License

Apache License 2.0. See `LICENSE` and `NOTICE`.
