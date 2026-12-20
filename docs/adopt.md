# Adopting the software factory

This file is the entry point for other Gold Valley repos. **Do not copy** process, templates, or standards into those repos. Point here. Future factory updates happen in `gvs-factory`; consuming `AGENTS.md` files stay as pointers.

## Install the skills

Install the factory as a plugin so the seven `gvs-*` skills are available: `/plugin marketplace add goldvalleysolutions/gvs-factory`, then `/plugin install gvs@gvs-factory-v1`. The plugin carries the process and standards the skills read. The pinning rule below still decides which version of the process a task follows.

## Pin factory `main` for one task

At the start of a task, pin goldvalleysolutions/gvs-factory `main` once for **both** the software-factory process and the shared standards (architecture, packaging, brand and style). Resolve `main` once:

```
git ls-remote https://github.com/goldvalleysolutions/gvs-factory.git refs/heads/main
```

Record the SHA. `git ls-remote` returns a foreign SHA, not an object in the consuming repo, so `git show <sha>:...` will not work there and is not required. Read factory docs at immutable GitHub URLs for that SHA (or an authenticated remote file tool). Do not clone factory into the consumer and do not copy standards. Example URLs (replace `<sha>` with the recorded SHA):

```
https://github.com/goldvalleysolutions/gvs-factory/blob/<sha>/docs/adopt.md
https://github.com/goldvalleysolutions/gvs-factory/blob/<sha>/docs/process.md
https://github.com/goldvalleysolutions/gvs-factory/blob/<sha>/standards/definition-of-done.md
https://github.com/goldvalleysolutions/gvs-factory/blob/<sha>/standards/bot-architecture.md
https://github.com/goldvalleysolutions/gvs-factory/blob/<sha>/standards/readme-template.md
https://github.com/goldvalleysolutions/gvs-factory/blob/<sha>/standards/brand-and-style.md
```

Do not move to a newer `main` mid-task. The next task resolves `main` again and gets the latest automatically. Do not add a repo-level standards pin, deviations file, or version pin beyond factory `main` at task start.

If `gvs-factory` is missing, private, or unreadable at that SHA, **FAIL explicitly**. Do not skip the brief and lane, the Full-lane plan, local verification, the two-pass `gvs-review`, evals for plugin or agent-behavior changes, or the 3-round cap.

There is no auto-updater, service, or worktree product.

## What to follow (read at the pinned SHA)

Software Factory v2 is defined in `docs/process.md`. In short:

1. **Standards.** Follow the repo's own living `docs/*-standards.md` files (bootstrapped with `gvs-init`), plus the shared standards when the task touches bots, brand, diagrams, or site/blog copy: `standards/bot-architecture.md`, `standards/readme-template.md`, `standards/brand-and-style.md`.
2. **Brief and lane.** `gvs-brief` writes the brief with acceptance criteria and assigns the Fast or Full lane. A Full-lane brief needs the human's approval.
3. **Plan (Full lane).** `gvs-plan` breaks the work into thin end-to-end slices against the repo's standards.
4. **Build.** `gvs-build` builds on a branch off `test` and opens a pull request into `test`.
5. **Local verification** on the exact head: `scripts/verify-local.sh`. gitleaks and Semgrep must run and pass.
6. **Review.** Independent two-pass `gvs-review` (four specialist lenses, then Arbiter triage), posted as a GitHub PR comment. At most 3 review rounds, then the human. Agents must not start round 4.
7. **Evals.** Bounded `gvs-eval` for plugin or agent-behavior changes.
8. **Ship.** `gvs-ship` squash-merges into `test`, writes the human-test checklist, enforces the WIP cap, and logs the run.
9. Only the human merges `test` into `main`.

Full text: the GitHub blob URLs above for `docs/process.md`, `standards/definition-of-done.md`, and the shared standards files at the pinned SHA.

In v2 the Arbiter is Pass 2 of every `gvs-review`: it keeps real defects and dismisses nitpicks, with a strict bar for dismissing architecture, UX pattern, and security findings. Do not add extra review machinery.

Keep project-specific security instructions and check commands in the consuming repo.

## Snippet for a consuming `AGENTS.md`

```
## Software factory

Do not copy factory process or shared standards into this repo.
At task start, pin goldvalleysolutions/gvs-factory `main`
(https://github.com/goldvalleysolutions/gvs-factory/blob/main/docs/adopt.md)
for process and shared standards.
If factory source is missing or unreadable, FAIL. Do not skip factory gates.
```
