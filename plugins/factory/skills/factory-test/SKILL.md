---
name: factory-test
description: Tests a factory work item independently against its spec, or runs its post-deploy checks against an environment.
disable-model-invocation: true
argument-hint: <id> [--env name]
---

# Test

Without `--env`: follow `<plugin-root>/references/stages/5-test.md` for the item. This can be run any time after build, including on an item someone built by hand.

With `--env <name>`: take the URL from `config.yaml` `environments.<name>.url`. Dispatch the `tester` agent to run only the **Post-deploy checks** in the item's test plan against that URL. Results go under a dated heading in `test-results.md`. Report pass or fail per check.
