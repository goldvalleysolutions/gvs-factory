---
name: factory-ship
description: Deploys a factory work item to an environment, watches it come up healthy, then runs its post-deploy tests.
disable-model-invocation: true
argument-hint: <id> --env <name>
---

# Ship

1. Read `environments.<name>` from `config.yaml`. If `deploy` is empty or `manual`, tell the human what to deploy (branch or PR) and wait for them to say it's out.
2. Otherwise confirm with the human before deploying anything other than a test or staging environment. Production publishes always need a human yes — even when `pipeline.unattended` is on. Run the deploy command only after that yes.
3. Watch: poll `health` until it returns 200, up to 10 minutes. Read deploy logs on failure.
4. Run `/factory-test <id> --env <name>`.
5. Comment the result on the source (Trello, Obsidian, chat): environment, version, post-deploy pass or fail.

**Done when** the environment is healthy and post-deploy checks have results, or the failure is reported with logs.
