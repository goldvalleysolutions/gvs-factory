---
name: factory-run
description: Works through every ready item on the configured board, each in a fresh context, stopping only for approvals and questions.
disable-model-invocation: true
---

# Run

You coordinate; you don't build. Keep your own context small: one status line per item.

1. Read `intake.sources` from `.factory/config.yaml`. List items in the ready list (Trello `ready_list`, or the Obsidian board's Ready column).
2. Skip items that already have a work item waiting on a human; list them at the end.
3. For each remaining item, in board order, run the `/factory-card` flow in a fresh context: a fresh agent where the host can start one (give it the card reference and the `factory-card` skill path), otherwise one item per session. Don't carry one item's files or conversation into the next.
4. After each item, read only `node <plugin-root>/scripts/factory.mjs status <id> --brief`. When it stopped for approval or questions, move to the next item.
5. Finish with a table: item, stage, status, what's needed from the human. Mention `/factory-board` for the live view.

**Done when** every ready item has been taken as far as it can go without a human.
