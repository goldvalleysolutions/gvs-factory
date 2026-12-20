---
name: factory-run
description: Works through every ready item on the configured board, one at a time, stopping only for approvals and questions.
disable-model-invocation: true
---

# Run

1. Read `intake.sources` from `.factory/config.yaml`. List items in the ready list (Trello `ready_list`, or the Obsidian board's Ready column).
2. Skip items that already have a work item waiting on a human; list them at the end.
3. For each remaining item, in board order, run the `/factory-card` flow. When it stops for approval or questions, move to the next item.
4. Finish with a table: item, stage, status, what's needed from the human.

**Done when** every ready item has been taken as far as it can go without a human.
