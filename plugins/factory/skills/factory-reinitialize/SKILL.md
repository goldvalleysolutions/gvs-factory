---
name: factory-reinitialize
description: Re-learns the codebase and refreshes the factory's knowledge files without losing decisions already made.
disable-model-invocation: true
---

# Reinitialize

1. Read every knowledge file and note each rule's ID and level. Rules marked `(confirmed)` or recorded from an answer are the human's decisions: keep them as they are.
2. Dispatch the `steward` agent per repo, telling it to write into `work/reinit-<date>/proposed/` in the factory's state directory (`factory.mjs path` prints it) instead of `knowledge/`.
3. Compare proposed with current. Sort into: new rules, rules the code no longer follows, version changes, new competing patterns.
4. Show an executive summary of the changes (counts per kind, at most ten lines) and offer the details.
5. Ask, as one form, which changes to accept. Apply accepted changes; keep IDs stable (retire, don't renumber).

**Done when** every proposed change is accepted, rejected or deferred, and the knowledge files reflect the accepted ones.
