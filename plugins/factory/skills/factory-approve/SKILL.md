---
name: factory-approve
description: Approves a factory work item's spec and its budget estimate so the build can start.
disable-model-invocation: true
argument-hint: <id>
---

# Approve

1. Show the spec's `## Summary`, acceptance criteria and **Estimate** for the item, so the approval is informed. Don't show the whole spec unless asked.
2. Run `node <plugin-root>/scripts/factory.mjs approve <id>`.
3. Fill the spec's **Approval** section (who, when). The spec is now immutable; later changes go in **Amendments**.
4. Continue the `/factory-card` flow from build, unless the human only wanted to approve.
