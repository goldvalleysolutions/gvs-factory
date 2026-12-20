---
name: gvs-init
description: Starts a new repository or onboards an existing one into the Gold Valley software factory, producing the repo's living docs/*-standards.md files after one interview round.
disable-model-invocation: true
---

# gvs-init

The factory root is two folders above this skill's base directory. `docs/process.md` there is the authority; this skill is the working checklist for its section named below. Section: 6, Living standards.

1. **Shape.** New web app: start from Next.js + Tailwind. Non-web: the closest approved shape in `standards/bot-architecture.md`. Existing repo: keep its shape and read it.
2. **Read** the code, README, AGENTS.md, CI config and any existing docs. Note the dominant way each recurring problem is solved (structure, data access, errors, validation, auth, components, styling, tests).
3. **Interview once.** One round of 5 to 7 questions, only on what the code and docs can't answer. Give each question concrete options.
4. **Write** `docs/architecture-standards.md` and `docs/ui-standards.md`, plus `docs/<topic>-standards.md` for any other area that needs one. Each standard names the approved shape and an example path. Add a change log section at the end of each.
5. **Wire the repo:** add the consuming-repo snippet from `docs/adopt.md` to the repo's `AGENTS.md`, make sure a `test` branch exists, and confirm `scripts/verify-local.sh` from the factory runs here (gitleaks and Semgrep installed).
6. **Approval.** Show the human a short summary of the standards. Commit to `test` only after their explicit OK.

**Done when** the standards files are approved and committed to `test`, and the repo's `AGENTS.md` points at the factory.
