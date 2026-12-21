---
name: factory-resume
description: Continues a factory work item after questions are answered, a spec is approved, or a budget is raised.
disable-model-invocation: true
argument-hint: <id>
---

# Resume

The engine is `node <plugin-root>/scripts/factory.mjs`; the plugin root is two folders above this skill's base directory.

1. Read `status.json`, `questions.md` and `answers.md` for the item.
2. If questions are open and the human answered in chat, record each with `answer <id> <qid> <text>`.
3. If the status is `budget-stop`, continue only if the human gave a new estimate: add a dated spec amendment with the figure and reason, then run `raise <id> <usd> <reason>`. Otherwise stop.
4. If the question was a round-limit or merge escalation, record the answer with `answer`; the engine grants fresh rounds. Act on the choice: another build round, `merge <id>` after a yes to merge, or `reject <id> <reason>`.
5. Continue the `/factory-card` flow from the item's current stage.
