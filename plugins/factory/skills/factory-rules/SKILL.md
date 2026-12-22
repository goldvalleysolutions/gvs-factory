---
name: factory-rules
description: Shows the project's standards from the factory knowledge files, by area or by rule ID.
disable-model-invocation: true
argument-hint: "[area | rule id]"
---

# Rules

- No argument: a table of areas (stack, backend, UI, frontend, testing, security, key flows) with rule counts and the three most important `must` rules each, then the shared standards in `knowledge/shared/` with the source and commit each came from.
- An area: every rule in that file, grouped by level.
- A rule ID: the rule, its example, its source, and where the code follows or breaks it (grep).

Changes go through `/factory-update` when the human asks for one.
