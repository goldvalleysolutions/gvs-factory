---
name: factory-reinitialize
description: Re-learns the codebase and refreshes the factory's knowledge files without losing decisions already made.
disable-model-invocation: true
---

# Reinitialize

1. Read every knowledge file and note each rule's ID and level. Rules marked `(confirmed)` or recorded from an answer are the human's decisions: keep them as they are.
2. Refresh shared standards: for each `config.yaml` `shared_standards` source, resolve the ref to a commit. Where it moved since the commit on a file's first line, fetch the new version into `work/reinit-<date>/proposed/shared/` and list the rules it adds, changes or drops, by ID.
3. Dispatch the `steward` agent per repo, telling it to write into `work/reinit-<date>/proposed/` in the factory's state directory (`factory.mjs path` prints it) instead of `knowledge/`.
4. Compare proposed with current. Sort into: new rules, rules the code no longer follows, version changes, new competing patterns, and shared-standard changes.
5. Show an executive summary of the changes (counts per kind, at most ten lines) and offer the details.
6. Ask, as one form, which changes to accept. Apply accepted changes; keep IDs stable (retire, don't renumber). An accepted shared-standard change replaces the whole file in `knowledge/shared/`, with the new commit on its first line.

**Done when** every proposed change is accepted, rejected or deferred, and the knowledge files reflect the accepted ones.
