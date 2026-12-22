---
name: factory-reject
description: Ends a factory work item as rejected, with the reason posted back to where the request came from.
disable-model-invocation: true
argument-hint: <id> <reason>
---

# Reject

The engine is `node <plugin-root>/scripts/factory.mjs`; the plugin root is two folders above this skill's base directory.

1. Run `reject <id> <reason>` with the human's reason in their words.
2. Post the reason on the source: a comment on the Trello card (and move it out of the ready list), a note on the Obsidian board item, or a chat reply.
3. If the item has a PR, close it and leave the branch for the human to delete.

**Done when** the engine shows the item rejected and the source has the reason.
