---
name: factory-update
description: Changes the factory for this project - knowledge rules, config, or the factory's own skills - locally or as a pull request.
disable-model-invocation: true
argument-hint: "[what to change]"
---

# Update

Run only when the human asks for it in their own words. The factory never starts or offers an update at the end of a work item.

1. Gather candidates: the request, `work/knowledge-proposals.md`, recent `/factory-feedback`, and telemetry (`telemetry/events.jsonl` in the factory's state directory: skills that never run, stages that hit loop or budget limits).
2. Sort each into:
   - **Project** (knowledge or config): edit `.factory/` here.
   - **Project override** of a factory skill or template: write to `.factory/overrides/`.
   - **Factory** (applies to every project): a change to this plugin.
3. Show each change as before and after. Ask once, as a form, which to apply, and for factory changes whether to apply **locally** or **open a PR** on the factory repo.
4. Apply. For a PR: branch the factory repo, commit, push and open the PR. Project-specific details never go into the factory repo.
5. Clear applied proposals. Leave deferred and rejected ones in the proposals file as they are: record nothing else about them and open no PR for them.

**Done when** every candidate is applied, rejected or deferred.
