---
name: factory-run
description: Works through every ready ticket in the configured intake sources, each in a fresh context, stopping only for approvals and questions.
disable-model-invocation: true
---

# Run

You coordinate; you don't build. Keep your own context small: one status line per item. You are the harness for these items: follow `<plugin-root>/HARNESS.md` (plugin root: two folders above this skill's base directory).

1. Run `sh <plugin-root>/scripts/factory-wrapper.sh doctor`. If it exits non-zero (Node 20+ missing or too old), show the output and stop. If it exits 0 but reports missing dependencies (gitleaks, semgrep, git), show the output, note that verification will be INCOMPLETE for missing scanners, and continue in reduced mode.
2. Read `intake` from `.factory/config.yaml`. If `mode` is `manual`, say so and point to `/factory-card`. Otherwise list the ready tickets for each source as `<plugin-root>/references/intake-sources.md` says.
3. Skip items that already have a work item waiting on a human; list them at the end. Run only tickets that were ready when you listed them: cards filed during the run (slices, findings) wait for the human to mark them ready.
4. Before starting each item, run `node <plugin-root>/scripts/factory.mjs wip`. If it exits 10, enough work is already waiting on the human (`pipeline.wip_limit`): start nothing new, and say which items are waiting and on what.
5. For each remaining item, in board order, run the `/factory-card` flow in a fresh context: a fresh agent where the host can start one (give it the card reference and the `factory-card` skill path), otherwise one item per session. Don't carry one item's files or conversation into the next.
6. After each item, read only `node <plugin-root>/scripts/factory.mjs handoff <id> --json`. When `message` is present and `needs` is approval, answers, budget or review, deliver that message to `message.to` (Grok Bot app, ticket comment or chat) and wait — never end silently. When it needs a merge the factory cleared, merge and report `merged`. Then move to the next item.
7. Finish with a table: item, stage, status, what's needed from the human. Mention `/factory-board` for the live view.

**Done when** every ready item has been taken as far as it can go without a human.
