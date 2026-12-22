---
name: factory-resume
description: Continues a factory work item after questions are answered, a spec is approved, or a budget is raised.
disable-model-invocation: true
argument-hint: <id>
---

# Resume

The engine is `node <plugin-root>/scripts/factory.mjs`; the plugin root is two folders above this skill's base directory.

1. Run `handoff <id> --json` and read `questions.md` and `answers.md` for the item.
2. If questions are open and the human answered in chat, record each with `answer <id> <qid> <text>`.
3. If the status is `budget-stop`, continue only if the human gave a new estimate: add a dated spec amendment with the figure and reason, then run `raise <id> <usd> <reason>`. Otherwise stop.
4. If the question was a round-limit or merge escalation, record the answer with `answer`. Add `--grant-round` only when the human chose another build round: that grants exactly one. Act on the choice: another build round, `merge <id> --human` after a yes to merge (then merge what it clears and report `merged <id>`), or `reject <id> <reason>`.
5. Build the option the human chose and nothing beyond it. Anything else you'd suggest goes in `work/backlog.md`.
6. Continue the `/factory-card` flow from the item's current stage.
