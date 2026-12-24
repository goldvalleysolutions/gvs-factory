---
name: factory-card
description: Takes one request - a ticket (Trello, GitHub, Jira, Linear), an Obsidian board item, an audit finding group or plain text - through the factory pipeline to a pull request.
disable-model-invocation: true
argument-hint: <card id | url | audit finding group | request text>
---

# Card

The engine is `node <plugin-root>/scripts/factory.mjs`; the plugin root is two folders above this skill's base directory. Read `<plugin-root>/references/pipeline.md` first, including **Context discipline**, and `<plugin-root>/HARNESS.md` once per session: it says what this session does as the harness and what the factory does.

1. Run `sh <plugin-root>/scripts/factory-wrapper.sh doctor`. If it exits non-zero (Node 20+ missing or too old), show the output and stop. If it exits 0 but reports missing dependencies (gitleaks, semgrep, git), show the output, note that verification will be INCOMPLETE for missing scanners, and continue in reduced mode.
2. If `.factory/config.yaml` is missing, run `/factory-initialize` first.
3. Work out the source from the argument: a ticket id or URL (see `<plugin-root>/references/intake-sources.md`), an Obsidian board item, an audit group (`audits/<name>/…#FS-2`), or text (chat).
4. If a work item for it already exists, behave as `/factory-resume <id>`.
5. Otherwise run the stages in order. At each stage, read only that stage's guide in `<plugin-root>/references/stages/`, follow it to its **Done when**, then move on with the engine. When the engine refuses a move, its message says what's missing: fix that, never work around it.
6. After approval, start the build from files: where the host can start a fresh agent, give it only the work-item path and the build guide.
7. Stop on exit 10 (questions), 11 (budget) or 20 (approval) and tell the human exactly what's needed and the command to continue this item. Exit 12 means back to build.
8. At `done`, follow **After done** in the ship guide: report, then stop. The request you were given is the whole scope.

**Done when** the engine shows the item as done, rejected, or stopped with a clear ask about this item.
