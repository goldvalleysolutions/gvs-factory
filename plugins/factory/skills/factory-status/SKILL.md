---
name: factory-status
description: Shows where factory work items stand - stage, status, budget and what each is waiting on.
disable-model-invocation: true
argument-hint: "[id]"
---

# Status

Run `node <plugin-root>/scripts/factory.mjs status [id] --brief` (plugin root: two folders above this skill's base directory). Show it as a short table. For items waiting on a human, show the open questions or the spec's `## Summary` and estimate, and the exact command to continue. For the live view, suggest `/factory-board`.
