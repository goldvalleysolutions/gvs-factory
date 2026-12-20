---
name: factory-card
description: Takes one request - a Trello card, an Obsidian board item, an audit finding group or plain text - through the factory pipeline to a pull request.
disable-model-invocation: true
argument-hint: <card id | url | audit finding group | request text>
---

# Card

The engine is `node <plugin-root>/scripts/factory.mjs`; the plugin root is two folders above this skill's base directory. Read `<plugin-root>/references/host-contract.md` and `<plugin-root>/references/pipeline.md` first.

1. If `.factory/config.yaml` is missing, run `/factory-initialize` first.
2. Work out the source from the argument: a Trello id or URL, an Obsidian board item, an audit group (`audits/<name>/…#FS-2`), or text (chat).
3. If a work item for it already exists, behave as `/factory-resume <id>`.
4. Otherwise run the stages in order. At each stage, read only that stage's guide in `<plugin-root>/references/stages/`, follow it to its **Done when**, then move on.
5. Stop on exit 10 (questions), 11 (budget) or 20 (approval) and tell the human exactly what's needed and the command to continue.

**Done when** the engine shows the item as done, or stopped with a clear ask.
